/* Face ID Local — client-side face embeddings + IndexedDB */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const DB_NAME = "face-id-local-db";
  const DB_VERSION = 1;
  const STORE = "people";
  const MODEL_URL = "https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@master/weights";
  const DISTANCE_THRESHOLD = 0.50; // Euclidean distance; calibrate with your own consenting test data.
  let db, stream, modelsReady = false, detecting = false, lastDetection = 0;
  let activeResultTab = "unknown";

  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, {keyPath:"id", autoIncrement:true});
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  function allPeople() {
    return new Promise((resolve,reject) => {
      const req = db.transaction(STORE,"readonly").objectStore(STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }
  function savePerson(person) {
    return new Promise((resolve,reject) => {
      const tx = db.transaction(STORE,"readwrite");
      const req = tx.objectStore(STORE).put(person);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  function deletePerson(id) {
    return new Promise((resolve,reject) => {
      const tx = db.transaction(STORE,"readwrite");
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
    });
  }
  const setMessage = (text, error=false) => {
    $("enrollMessage").textContent = text;
    $("enrollMessage").style.color = error ? "#ffaaaa" : "#5bd6a0";
  };

  async function loadModels() {
    try {
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
        faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
        faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL)
      ]);
      modelsReady = true;
      $("modelDot").classList.add("ready");
      $("modelStatus").textContent = "Mô hình đã sẵn sàng";
      $("capture").disabled = !stream;
    } catch (err) {
      $("modelStatus").textContent = "Không tải được mô hình";
      $("modelDot").style.background = "#ff7777";
      console.error(err);
      alert("Không tải được mô hình nhận diện. Hãy kiểm tra Internet rồi tải lại trang.");
    }
  }

  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      alert("Trình duyệt không hỗ trợ camera hoặc trang chưa chạy qua HTTPS/localhost.");
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:"user",width:{ideal:1280},height:{ideal:720}},audio:false});
      $("video").srcObject = stream;
      await $("video").play();
      $("video").classList.add("active");
      $("placeholder").hidden = true;
      $("cameraStatus").textContent = "Camera đang bật";
      $("startCamera").disabled = true;
      $("stopCamera").disabled = false;
      $("capture").disabled = !modelsReady;
      detecting = true;
      recognitionLoop();
    } catch (e) {
      alert("Không mở được camera: " + e.message + ". Hãy cấp quyền camera cho trang web.");
    }
  }
  function stopCamera() {
    detecting = false;
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null;
    $("video").srcObject = null;
    $("video").classList.remove("active");
    $("placeholder").hidden = false;
    $("cameraStatus").textContent = "Camera chưa bật";
    $("startCamera").disabled = false;
    $("stopCamera").disabled = true;
    $("capture").disabled = true;
    $("matchName").textContent = "Chưa có kết quả";
    $("matchMeta").textContent = "Đưa khuôn mặt vào giữa khung hình";
    $("matchState").textContent = "—";
    $("matchState").className = "match-state";
    const c = $("overlay").getContext("2d"); c.clearRect(0,0,$("overlay").width,$("overlay").height);
  }

  async function detectOne() {
    const video = $("video");
    if (!modelsReady || video.readyState < 2) return null;
    return faceapi.detectAllFaces(video,new faceapi.TinyFaceDetectorOptions({inputSize:320,scoreThreshold:0.5}))
      .withFaceLandmarks().withFaceDescriptors();
  }

  async function recognitionLoop() {
    if (!detecting) return;
    const now = performance.now();
    if (now-lastDetection > 450 && modelsReady && $("video").readyState >= 2) {
      lastDetection = now;
      try {
        const detections = await detectOne();
        const canvas = $("overlay"), video = $("video");
        const size = {width:video.videoWidth,height:video.videoHeight};
        if (size.width && size.height) {
          faceapi.matchDimensions(canvas,size);
          const resized = faceapi.resizeResults(detections,size);
          const ctx = canvas.getContext("2d");
          ctx.clearRect(0,0,canvas.width,canvas.height);
          if (resized.length) {
            const people = await allPeople();
            const results = resized.map((face,index) => ({
              index: index + 1,
              face,
              match: identify(face.descriptor,people)
            }));
            // Draw a separate rectangle and identity label for every detected face.
            const ctx = canvas.getContext("2d");
            ctx.clearRect(0,0,canvas.width,canvas.height);
            for (const item of results) {
              const box = item.face.detection.box;
              const known = Boolean(item.match);
              const color = known ? "#5bd6a0" : "#ffc66d";
              ctx.strokeStyle = color;
              ctx.lineWidth = 3;
              ctx.strokeRect(box.x,box.y,box.width,box.height);
              const label = known ? item.match.person.name : `Chưa có dữ liệu #${item.index}`;
              ctx.font = "bold 14px sans-serif";
              const width = Math.min(canvas.width - box.x, ctx.measureText(label).width + 14);
              ctx.fillStyle = color;
              ctx.fillRect(box.x,Math.max(0,box.y-25),width,24);
              ctx.fillStyle = "#101827";
              ctx.fillText(label,box.x+7,Math.max(17,box.y-8),width-10);
            }
            renderLiveResults(results);
            const known = results.filter(x=>x.match);
            const unknown = results.filter(x=>!x.match);
            if (results.length === 1 && known.length === 1) {
              $("matchName").textContent = known[0].match.person.name;
              $("matchMeta").textContent = `Khớp gần nhất · khoảng cách ${known[0].match.distance.toFixed(3)}`;
              $("matchState").textContent = "ĐÃ NHẬN DIỆN";
              $("matchState").className = "match-state known";
            } else if (results.length === 1 && unknown.length === 1) {
              $("matchName").textContent = "Unknown / Chưa đăng ký";
              $("matchMeta").textContent = "Khuôn mặt này chưa khớp với dữ liệu đã lưu";
              $("matchState").textContent = "CHƯA BIẾT";
              $("matchState").className = "match-state unknown";
            } else {
              $("matchName").textContent = `${known.length} đã nhận diện · ${unknown.length} chưa có dữ liệu`;
              $("matchMeta").textContent = `Đang theo dõi ${results.length} khuôn mặt cùng lúc`;
              $("matchState").textContent = `${results.length} KHUÔN MẶT`;
              $("matchState").className = "match-state";
            }
          } else {
            $("matchName").textContent = "Không phát hiện khuôn mặt";
            $("matchMeta").textContent = "Đưa một khuôn mặt vào giữa khung hình";
            $("matchState").textContent = "—";
            $("matchState").className = "match-state";
            renderLiveResults([]);
          }
        }
      } catch(e) { console.warn("Detection frame failed",e); }
    }
    requestAnimationFrame(recognitionLoop);
  }

  function renderLiveResults(results) {
    const known = results.filter(x=>x.match);
    const unknown = results.filter(x=>!x.match);
    $("knownCount").textContent = known.length;
    $("unknownCount").textContent = unknown.length;
    const fill = (container,items,isKnown) => {
      const node = $(container);
      node.replaceChildren();
      if (!items.length) {
        const empty = document.createElement("div");
        empty.className = "empty compact";
        empty.textContent = isKnown ? "Chưa nhận diện được ai." : "Chưa phát hiện khuôn mặt lạ.";
        node.append(empty);
        return;
      }
      for (const item of items) {
        const row = document.createElement("div"); row.className = "result-item";
        const info = document.createElement("div");
        const title = document.createElement("strong");
        title.textContent = isKnown ? item.match.person.name : `Khuôn mặt chưa có dữ liệu #${item.index}`;
        const detail = document.createElement("small");
        detail.textContent = isKnown
          ? `Khuôn mặt #${item.index} · khoảng cách ${item.match.distance.toFixed(3)} · ${item.match.samples} mẫu đã lưu`
          : `Khuôn mặt #${item.index} · chưa tìm thấy danh tính phù hợp`;
        info.append(title,detail);
        const tag = document.createElement("span");
        tag.className = "result-tag" + (isKnown ? " known" : "");
        tag.textContent = isKnown ? "Đã nhận diện" : "Chưa có dữ liệu";
        row.append(info,tag); node.append(row);
      }
    };
    fill("knownResults",known,true);
    fill("unknownResults",unknown,false);
  }

  function identify(descriptor,people) {
    let best = null;
    for (const person of people) {
      for (const sample of person.samples || []) {
        const distance = faceapi.euclideanDistance(descriptor, sample.descriptor);
        if (!best || distance < best.distance) best = {person,distance,samples:person.samples.length};
      }
    }
    return best && best.distance <= DISTANCE_THRESHOLD ? best : null;
  }

  async function captureSample() {
    const name = $("personName").value.trim();
    if (!name) return setMessage("Vui lòng nhập tên người.",true);
    if (!$("consent").checked) return setMessage("Cần xác nhận đã có sự đồng ý của người được đăng ký.",true);
    if (!stream || !modelsReady) return setMessage("Hãy bật camera và chờ mô hình sẵn sàng.",true);
    try {
      const detections = await detectOne();
      if (!detections || detections.length !== 1) return setMessage(detections?.length > 1 ? "Khung hình phải chỉ có một khuôn mặt." : "Không tìm thấy khuôn mặt. Hãy nhìn vào camera.",true);
      const d = detections[0];
      if (d.detection.score < 0.75) return setMessage("Khuôn mặt chưa đủ rõ. Hãy tăng ánh sáng và đứng gần camera hơn.",true);
      const pose = $("poseSelect").value;
      const people = await allPeople();
      let person = people.find(p => p.name.toLocaleLowerCase() === name.toLocaleLowerCase());
      if (!person) {
        person = {name, note:$("personNote").value.trim(), createdAt:new Date().toISOString(), samples:[]};
      } else if ($("personNote").value.trim()) {
        person.note = $("personNote").value.trim();
      }
      person.samples.push({pose,descriptor:Array.from(d.descriptor),createdAt:new Date().toISOString()});
      await savePerson(person);
      setMessage(`Đã lưu mẫu "${pose}" cho ${name}. Tổng cộng ${person.samples.length} mẫu.`);
      await renderPeople();
    } catch(e) {
      console.error(e); setMessage("Không thể lưu mẫu: "+e.message,true);
    }
  }

  async function renderPeople() {
    const people = await allPeople();
    $("peopleCount").textContent = `${people.length} người`;
    const list = $("peopleList");
    if (!people.length) { list.innerHTML = '<div class="empty">Chưa có dữ liệu. Hãy đăng ký người đầu tiên.</div>'; return; }
    list.replaceChildren();
    people.sort((a,b)=>a.name.localeCompare(b.name,"vi"));
    for (const p of people) {
      const card = document.createElement("div"); card.className="person";
      const top = document.createElement("div"); top.className="person-top";
      const name = document.createElement("strong"); name.textContent=p.name;
      const count = document.createElement("span"); count.className="count"; count.textContent=`${p.samples?.length||0} mẫu`;
      top.append(name,count);
      const note = document.createElement("small"); note.textContent=p.note || "Không có ghi chú";
      const poses = document.createElement("div"); poses.className="poses";
      const poseCounts = {};
      (p.samples||[]).forEach(s=>poseCounts[s.pose]=(poseCounts[s.pose]||0)+1);
      poses.textContent = Object.entries(poseCounts).map(([k,v])=>`${k}: ${v}`).join(" · ") || "Chưa có góc";
      const del = document.createElement("button"); del.className="delete"; del.textContent="Xóa hồ sơ";
      del.addEventListener("click",async()=>{ if(confirm(`Xóa toàn bộ dữ liệu khuôn mặt của ${p.name}?`)){await deletePerson(p.id);await renderPeople();}});
      card.append(top,note,poses,del); list.append(card);
    }
  }

  function exportBackup() {
    allPeople().then(people=>{
      const blob = new Blob([JSON.stringify({format:"face-id-local-backup-v1",exportedAt:new Date().toISOString(),people},null,2)],{type:"application/json"});
      const url=URL.createObjectURL(blob), a=document.createElement("a");
      a.href=url;a.download="face-id-local-backup.json";a.click();URL.revokeObjectURL(url);
    });
  }
  async function importBackup(file) {
    try {
      const data=JSON.parse(await file.text());
      if(data.format!=="face-id-local-backup-v1" || !Array.isArray(data.people)) throw new Error("Sai định dạng bản sao lưu.");
      if(!confirm(`Nhập ${data.people.length} hồ sơ? Hồ sơ trùng tên sẽ được gộp mẫu.`)) return;
      const current=await allPeople();
      for(const incoming of data.people) {
        if(!incoming.name || !Array.isArray(incoming.samples)) continue;
        const existing=current.find(p=>p.name.toLocaleLowerCase()===incoming.name.toLocaleLowerCase());
        if(existing) {
          existing.samples=[...(existing.samples||[]),...incoming.samples];
          existing.note=existing.note||incoming.note||"";
          await savePerson(existing);
        } else {
          delete incoming.id;
          await savePerson(incoming);
        }
      }
      await renderPeople(); alert("Đã nhập bản sao lưu.");
    } catch(e) { alert("Không nhập được: "+e.message); }
    $("importData").value="";
  }

  function selectResultTab(tab) {
    activeResultTab = tab;
    $("unknownResults").hidden = tab !== "unknown";
    $("knownResults").hidden = tab !== "known";
    $("unknownTab").classList.toggle("active",tab === "unknown");
    $("knownTab").classList.toggle("active",tab === "known");
    $("unknownTab").setAttribute("aria-selected",String(tab === "unknown"));
    $("knownTab").setAttribute("aria-selected",String(tab === "known"));
  }
  $("unknownTab").addEventListener("click",()=>selectResultTab("unknown"));
  $("knownTab").addEventListener("click",()=>selectResultTab("known"));

  $("startCamera").addEventListener("click",startCamera);
  $("stopCamera").addEventListener("click",stopCamera);
  $("capture").addEventListener("click",captureSample);
  $("exportData").addEventListener("click",exportBackup);
  $("importData").addEventListener("change",e=>{if(e.target.files[0])importBackup(e.target.files[0]);});
  $("poseSelect").addEventListener("change",()=>{
    const tips={"Chính diện":"Nhìn thẳng camera, giữ nét mặt tự nhiên và đủ sáng.","Quay trái":"Xoay đầu sang trái khoảng 30–45 độ, vẫn để khuôn mặt rõ.","Quay phải":"Xoay đầu sang phải khoảng 30–45 độ, vẫn để khuôn mặt rõ.","Nhìn lên":"Ngẩng đầu nhẹ, không để cằm che khuôn mặt.","Nhìn xuống":"Cúi đầu nhẹ, giữ khuôn mặt trong khung hình."};
    $("poseTip").textContent=tips[$("poseSelect").value];
  });
  window.addEventListener("beforeunload",stopCamera);
  (async()=>{try{db=await openDB();await renderPeople();await loadModels();}catch(e){$("modelStatus").textContent="Lỗi khởi tạo";console.error(e);}})();
})();

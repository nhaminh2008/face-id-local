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
            faceapi.draw.drawDetections(canvas,resized);
            const people = await allPeople();
            const found = identify(resized[0].descriptor,people);
            if (found) {
              $("matchName").textContent = found.person.name;
              $("matchMeta").textContent = `Khớp gần nhất · khoảng cách ${found.distance.toFixed(3)} · ${found.samples} mẫu`;
              $("matchState").textContent = "ĐÃ NHẬN DIỆN";
              $("matchState").className = "match-state known";
            } else {
              $("matchName").textContent = "Unknown / Chưa đăng ký";
              $("matchMeta").textContent = people.length ? "Không có mẫu nào vượt ngưỡng khớp" : "Cơ sở dữ liệu chưa có người";
              $("matchState").textContent = "CHƯA BIẾT";
              $("matchState").className = "match-state unknown";
            }
          } else {
            $("matchName").textContent = "Không phát hiện khuôn mặt";
            $("matchMeta").textContent = "Đưa một khuôn mặt vào giữa khung hình";
            $("matchState").textContent = "—";
            $("matchState").className = "match-state";
          }
        }
      } catch(e) { console.warn("Detection frame failed",e); }
    }
    requestAnimationFrame(recognitionLoop);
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

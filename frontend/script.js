// frontend/script.js
// Fully upgraded Weather Probability Dashboard Script

// ---------- Config ----------
const API_BASE = "https://weather-backend.onrender.com";
const WEATHER_ENDPOINT = `${API_BASE}/api/weather`;
const EXPORT_JSON_ENDPOINT = `${API_BASE}/api/export/json`;
const EXPORT_CSV_ENDPOINT = `${API_BASE}/api/export/csv`;
const NOMINATIM_BASE = "https://nominatim.openstreetmap.org/search";

// ---------- Map setup ----------
const map = L.map('map').setView([20.5937, 78.9629], 5);
let marker = null;

L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
}).addTo(map);

function setMarker(lat, lng, label) {
  if (marker) marker.setLatLng([lat, lng]);
  else marker = L.marker([lat, lng]).addTo(map);

  const display = label || `Selected Location: ${lat.toFixed(6)}, ${lng.toFixed(6)}`;
  selectedLocationDiv.textContent = display;
  locationInput.value = `${lat.toFixed(6)},${lng.toFixed(6)}`;
  map.setView([lat, lng], Math.max(6, map.getZoom()));
}

map.on('click', (e) => setMarker(e.latlng.lat, e.latlng.lng));

// ---------- DOM refs ----------
const selectedLocationDiv = document.getElementById("selected-location");
const locationInput = document.getElementById("location-search");
const dateInput = document.getElementById("date-select");
const thresholdInput = document.getElementById("probability-threshold");
const conditionCards = document.querySelectorAll(".condition-card");
const queryBtn = document.getElementById("query-btn");
const resetBtn = document.getElementById("reset-btn");
const downloadJSONBtn = document.getElementById("download-json");
const downloadCSVBtn = document.getElementById("download-csv");
const loadingDiv = document.getElementById("loading-results");
const noResultsDiv = document.getElementById("no-results");
const resultsContent = document.getElementById("results-content");
const resultsLocation = document.getElementById("results-location");
const resultsDate = document.getElementById("results-date");
const probabilityCardsDiv = document.getElementById("probability-cards");
const dataTableBody = document.getElementById("data-table-body");
const probabilityCanvas = document.getElementById("probability-chart");
const trendCanvas = document.getElementById("trend-chart");

// Autocomplete elements
let searchBtn = document.getElementById("search-location-btn");
let useLocBtn = document.getElementById("use-location-btn");
let autocompleteContainer = document.getElementById("autocomplete-list");

if (!autocompleteContainer) {
  autocompleteContainer = document.createElement("div");
  autocompleteContainer.id = "autocomplete-list";
  locationInput.parentNode.insertBefore(autocompleteContainer, locationInput.nextSibling);
  const list = document.createElement("div");
  list.id = "autocomplete-results";
  autocompleteContainer.appendChild(list);
}
const autocompleteResults = document.getElementById("autocomplete-results");
let currentFocus = -1;

// ---------- Utilities ----------
function debounce(fn, ms) { let t; return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); }; }
function toast(msg) { try { alert(msg); } catch(e) { console.log(msg); } }
function showLoading(flag) { if (loadingDiv) loadingDiv.style.display = flag ? 'block' : 'none'; }
function showResults(flag) { if (resultsContent) resultsContent.style.display = flag ? 'block' : 'none'; }
function showNoResults(flag) { if (noResultsDiv) noResultsDiv.style.display = flag ? 'block' : 'none'; }
function getSelectedConditions() { return Array.from(conditionCards).filter(c => c.classList.contains('selected')).map(c => c.dataset.condition); }
function getContrastYIQ(hex) {
  if (!hex) return 'black';
  hex = hex.replace('#',''); if(hex.length<6) return 'black';
  const r=parseInt(hex.substr(0,2),16), g=parseInt(hex.substr(2,2),16), b=parseInt(hex.substr(4,2),16);
  return ((r*299+g*587+b*114)/1000)>=128?'black':'white';
}
function clearAutocomplete() { if (autocompleteResults) autocompleteResults.innerHTML = ""; }
function showSmallLoading(show, btn) { if(!btn) return; if(show){ btn.disabled=true; btn.dataset.orig=btn.textContent; btn.textContent="Searching..."; } else { btn.disabled=false; if(btn.dataset.orig) btn.textContent=btn.dataset.orig; } }

// ---------- Nominatim Search ----------
async function nominatimSearch(query) {
  const url = `${NOMINATIM_BASE}?format=json&limit=8&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { "Accept":"application/json","User-Agent":"WeatherDashboard/1.0" }});
  if(!res.ok) throw new Error("Location search failed");
  return res.json();
}

function createAutocompleteItem(place){
  const item = document.createElement("div");
  item.style.padding="8px 12px"; item.style.cursor="pointer"; item.style.borderBottom="1px solid rgba(0,0,0,0.04)";
  item.innerHTML = `<div style="font-weight:600">${place.display_name.split(",")[0]}</div>
                    <div style="font-size:12px;color:#555">${place.display_name}</div>`;
  item.addEventListener("click", ()=>{ setMarker(parseFloat(place.lat), parseFloat(place.lon), place.display_name); clearAutocomplete(); });
  return item;
}

const onTypeSearch = debounce(async () => {
  const q = locationInput.value.trim(); if(!q){ clearAutocomplete(); return; }
  try { const data = await nominatimSearch(q); clearAutocomplete();
    if(!data.length){ const no=document.createElement("div"); no.textContent="No locations found"; autocompleteResults.appendChild(no); return; }
    data.forEach(place => autocompleteResults.appendChild(createAutocompleteItem(place)));
  } catch(e){ console.error(e); clearAutocomplete(); }
}, 350);

locationInput.addEventListener("input", onTypeSearch);

locationInput.addEventListener("keydown", function(e){
  const items = autocompleteResults.getElementsByTagName("div"); if(!items) return;
  if(e.key==="ArrowDown"){ currentFocus++; addActive(items); e.preventDefault(); }
  else if(e.key==="ArrowUp"){ currentFocus--; addActive(items); e.preventDefault(); }
  else if(e.key==="Enter"){ e.preventDefault(); if(currentFocus>-1) items[currentFocus].click(); else searchLocationByName(); }
});

function addActive(items){ if(!items) return; removeActive(items); if(currentFocus>=items.length) currentFocus=0; if(currentFocus<0) currentFocus=items.length-1; items[currentFocus].classList.add("autocomplete-active"); }
function removeActive(items){ for(let i=0;i<items.length;i++) items[i].classList.remove("autocomplete-active"); }

// ---------- Search by name ----------
async function searchLocationByName(){
  const q = locationInput.value.trim(); if(!q){ toast("Type a place name to search"); return; }
  showSmallLoading(true, searchBtn);
  try{ const results = await nominatimSearch(q);
    if(!results.length){ toast("No location found"); return; }
    const place = results[0]; setMarker(parseFloat(place.lat), parseFloat(place.lon), place.display_name);
    map.setView([parseFloat(place.lat), parseFloat(place.lon)],10);
  } catch(e){ console.error(e); toast("Location search failed"); }
  finally{ showSmallLoading(false, searchBtn); clearAutocomplete(); }
}
searchBtn.addEventListener("click", searchLocationByName);

// ---------- Use My Location ----------
useLocBtn.addEventListener("click", ()=>{
  if(!navigator.geolocation){ toast("Geolocation not supported"); return; }
  useLocBtn.disabled=true; useLocBtn.textContent="Locating...";
  navigator.geolocation.getCurrentPosition((pos)=>{
    const lat=pos.coords.latitude, lng=pos.coords.longitude;
    setMarker(lat,lng,"Your location"); map.setView([lat,lng],10);
    useLocBtn.disabled=false; useLocBtn.textContent="Use my location";
  }, err=>{ toast("Unable to get your location"); useLocBtn.disabled=false; useLocBtn.textContent="Use my location"; }, { enableHighAccuracy:true, timeout:10000 });
});

// ---------- Condition cards ----------
conditionCards.forEach(card=>{
  card.addEventListener('click', ()=>card.classList.toggle('selected'));
  card.addEventListener('keydown', e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); card.classList.toggle('selected'); } });
});

// ---------- Fetch Weather ----------
let probabilityChart=null, trendChart=null;

async function fetchWeather(){
  const loc=locationInput.value.trim(), date=dateInput.value, threshold=Number(thresholdInput.value||50), conditions=getSelectedConditions();
  if(!loc){ toast("Select a location or search by name"); return; }
  if(!date){ toast("Select a date"); return; }
  if(!conditions.length){ toast("Pick at least one condition"); return; }

  const parts=loc.split(",").map(s=>s.trim());
  if(parts.length<2){ toast("Coordinates must be in 'lat,lng'"); return; }
  const lat=parseFloat(parts[0]), lng=parseFloat(parts[1]);
  if(isNaN(lat)||isNaN(lng)){ toast("Invalid coordinates"); return; }

  showLoading(true); showResults(false); showNoResults(false);

  try{
    const resp = await fetch(WEATHER_ENDPOINT,{
      method:"POST", headers:{"Content-Type":"application/json"},
      body: JSON.stringify({lat,lng,date,threshold,conditions})
    });
    if(!resp.ok){ const txt=await resp.text(); throw new Error(`Backend ${resp.status}: ${txt}`); }
    const data = await resp.json();
    if(!data||!Array.isArray(data.probabilities)){ showNoResults(true); return; }

    resultsLocation.textContent=data.location_name||`${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    resultsDate.textContent=data.date||date;

    probabilityCardsDiv.innerHTML="";
    data.probabilities.forEach((p,i)=>{
      const card=document.createElement('div'); card.className='probability-card';
      card.style.backgroundColor=p.color||'#ddd'; card.style.color=getContrastYIQ(p.color||'#ddd');
      card.innerHTML=`<div class="label">${p.parameter}</div><div class="value">${p.value??'-'}%</div>`;
      probabilityCardsDiv.appendChild(card);
      setTimeout(()=>card.classList.add('show'), i*50);
    });

    createProbabilityChart(data.probabilities);
    if(data.trend) createTrendChart(data.trend);
    populateDataTable(data.probabilities);
    showResults(true);
  } catch(e){ console.error(e); toast("Error fetching data: "+(e.message||e)); }
  finally{ showLoading(false); }
}
queryBtn.addEventListener('click', fetchWeather);

// ---------- Charts ----------
function createProbabilityChart(probabilities){
  if(!probabilityCanvas) return;
  const ctx = probabilityCanvas.getContext('2d'); if(probabilityChart) probabilityChart.destroy();
  probabilityChart = new Chart(ctx,{
    type:'bar',
    data:{ labels: probabilities.map(p=>p.parameter), datasets:[{label:'Probability (%)', data:probabilities.map(p=>p.value??0), backgroundColor:probabilities.map(p=>p.color||'#0b3d91'), borderRadius:6}] },
    options:{ responsive:true, scales:{ y:{ beginAtZero:true, max:100 } } }
  });
}

function createTrendChart(trend){
  if(!trendCanvas||!trend) return;
  const ctx = trendCanvas.getContext('2d'); if(trendChart) trendChart.destroy();
  trendChart = new Chart(ctx,{
    type:'line',
    data:{ labels: trend.years, datasets: trend.conditions.map(c=>({label:c.name,data:c.values,borderColor:c.color||'#0b3d91',backgroundColor:(c.color||'#0b3d91')+'33',fill:true,tension:0.3})) },
    options:{ responsive:true }
  });
}

function populateDataTable(probabilities){
  if(!dataTableBody) return;
  dataTableBody.innerHTML='';
  probabilities.forEach(p=>{
    const tr=document.createElement('tr');
    tr.innerHTML=`<td>${p.parameter}</td><td>${p.value??'-'}</td><td>${p.raw??'-'}</td><td>${p.value!=null?(p.value>50?'high':'low'):'-'}</td>`;
    dataTableBody.appendChild(tr);
  });
}

// ---------- Export ----------
downloadJSONBtn.addEventListener('click', ()=>{
  const loc=locationInput.value.trim(), date=dateInput.value, cond=getSelectedConditions().join(',');
  if(!loc||!date){ toast('Select location and date first'); return; }
  const [lat,lng]=loc.split(',').map(s=>s.trim());
  window.open(`${EXPORT_JSON_ENDPOINT}?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}&date=${encodeURIComponent(date)}&conditions=${encodeURIComponent(cond)}`, '_blank');
});

downloadCSVBtn.addEventListener('click', ()=>{
  const loc=locationInput.value.trim(), date=dateInput.value, cond=getSelectedConditions().join(',');
  if(!loc||!date){ toast('Select location and date first'); return; }
  const [lat,lng]=loc.split(',').map(s=>s.trim());
  window.open(`${EXPORT_CSV_ENDPOINT}?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}&date=${encodeURIComponent(date)}&conditions=${encodeURIComponent(cond)}`, '_blank');
});

// ---------- Reset ----------
resetBtn.addEventListener('click', ()=>{
  locationInput.value=''; dateInput.value=''; thresholdInput.value=50;
  conditionCards.forEach(c=>c.classList.remove('selected'));
  if(marker){ map.removeLayer(marker); marker=null; }
  probabilityCardsDiv.innerHTML='';
  if(probabilityChart){ probabilityChart.destroy(); probabilityChart=null; }
  if(trendChart){ trendChart.destroy(); trendChart=null; }
  dataTableBody.innerHTML=''; showResults(false); showNoResults(true);
});

// ---------- Tabs ----------
const tabs = document.querySelectorAll('.tab');
const tabContents = document.querySelectorAll('.tab-content');
tabs.forEach(tab => {
  tab.addEventListener('click', ()=>{
    tabs.forEach(t=>t.classList.remove('active')); tab.classList.add('active');
    const target = tab.dataset.tab;
    tabContents.forEach(tc=>tc.classList.remove('active'));
    document.getElementById(`${target}-tab`).classList.add('active');
  });
});

// ---------- Dark Mode Toggle ----------
const toggleThemeBtn = document.getElementById("toggle-theme");
toggleThemeBtn.addEventListener("click", ()=>{
  document.body.classList.toggle("dark-mode");
  toggleThemeBtn.setAttribute("aria-pressed", document.body.classList.contains("dark-mode"));
});

// ---------- Autocomplete outside click ----------
document.addEventListener('click', (e)=>{
  if(!autocompleteContainer.contains(e.target)&&e.target!==locationInput){ clearAutocomplete(); }
});

// ---------- Init ----------
window.addEventListener('load', ()=>{
  if(dateInput) dateInput.valueAsDate = new Date();
});

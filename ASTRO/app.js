// Variables globales
let rawData = [];
let currentFiltered = [];
let map, markersLayer;

// Inicializar el mapa al cargar la página
window.addEventListener('DOMContentLoaded', () => {
    map = L.map('map').setView([4.85, -74.06], 8); // Centro aproximado de Cundinamarca
    // Definir los tile layers
    const tileLayers = {
        standard: L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap contributors'
        }),
        satellite: L.layerGroup([
            L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
                attribution: '© Esri & contributors'
            }),
            L.tileLayer('https://{s}.basemaps.cartocdn.com/light_only_labels/{z}/{x}/{y}{r}.png', {
                attribution: ''
            })
        ]),
        dark: L.layerGroup([
            L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
                attribution: '© OpenStreetMap contributors © CartoDB'
            }),
            L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_only_labels/{z}/{x}/{y}{r}.png', {
                attribution: ''
            })
        ])
    };
    // Añadir el tile layer estándar por defecto
    tileLayers.standard.addTo(map);
    let currentLayer = tileLayers.standard;
    let currentMode = 'standard';
    markersLayer = L.layerGroup().addTo(map);

    // Poblar el select de municipios al cargar los datos
    function poblarMunicipios() {
        const select = document.getElementById('municipioSelect');
        if(!select) return;
        // Extraer municipios únicos
        const municipios = Array.from(new Set(rawData.map(r => (r.Municipio || r.municipio || '').toString().trim()))).filter(m => m);
        select.innerHTML = '<option value="">Selecciona municipio...</option>' + municipios.map(m => `<option value="${m}">${m}</option>`).join('');
    }

    // Cargar CSV actualizado
    Papa.parse('predicciones_climaticas_cundinamarca_2025_Q4.csv', {
        download: true,
        header: true,
        complete: function(results) {
            rawData = results.data;
            poblarMunicipios();
            // Renderizar para la fecha de hoy por defecto
            const hoy = new Date().toISOString().slice(0,10);
            document.getElementById('datePicker').value = hoy;
            renderMarkersForDate(hoy);
        }
    });

    // Eventos de controles
    document.getElementById('datePicker').addEventListener('change', e => {
        renderMarkersForDate(e.target.value);
    });
    document.getElementById('resetBtn').addEventListener('click', () => {
        const hoy = new Date().toISOString().slice(0,10);
        document.getElementById('datePicker').value = hoy;
        renderMarkersForDate(hoy);
    });
    document.getElementById('downloadJson').addEventListener('click', () => {
        const blob = new Blob([JSON.stringify(currentFiltered, null, 2)], {type: 'application/json'});
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'predicciones_filtradas.json';
        a.click();
        URL.revokeObjectURL(url);
    });

    // Funcionalidad para avanzar y retroceder días
    function cambiarDia(offset) {
        const dateInput = document.getElementById('datePicker');
        let fecha = dateInput.value;
        if(!fecha) return;
        const d = new Date(fecha);
        d.setDate(d.getDate() + offset);
        const nuevaFecha = d.toISOString().slice(0,10);
        dateInput.value = nuevaFecha;
        renderMarkersForDate(nuevaFecha);
    }
    document.getElementById('prevDay').addEventListener('click', () => cambiarDia(-1));
    document.getElementById('nextDay').addEventListener('click', () => cambiarDia(1));

    // Modo de mapa: cambiar tile layer
    document.querySelectorAll('.map-mode-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const mode = btn.getAttribute('data-mode');
            if(tileLayers[mode] && currentLayer !== tileLayers[mode]) {
                map.removeLayer(currentLayer);
                tileLayers[mode].addTo(map);
                currentLayer = tileLayers[mode];
                currentMode = mode;
                // Actualizar contorno de los iconos
                document.querySelectorAll('.custom-marker').forEach(el => {
                    el.classList.remove('outline-dark', 'outline-light');
                    if(mode === 'dark' || mode === 'satellite') {
                        el.classList.add('outline-light');
                    } else {
                        el.classList.add('outline-dark');
                    }
                });
            }
        });
    });

    // Al crear cada marcador, asignar la clase de contorno según el modo
    window.getCurrentMarkerOutline = function() {
        return (currentMode === 'dark' || currentMode === 'satellite') ? 'outline-light' : 'outline-dark';
    };

    // Buscador de municipio con select
    document.getElementById('buscarMunicipioBtn').addEventListener('click', () => {
        const select = document.getElementById('municipioSelect');
        const nombre = select.value.trim().toLowerCase();
        if(!nombre) return;
        // Buscar en todos los datos cargados
        const municipio = rawData.find(r => {
            const m = (r.Municipio || r.municipio || '').toString().trim().toLowerCase();
            return m === nombre;
        });
        if(municipio && municipio.latitud && municipio.longitud) {
            const lat = parseFloat(municipio.latitud || municipio.Latitud);
            const lon = parseFloat(municipio.longitud || municipio.Longitud);
            if(!isNaN(lat) && !isNaN(lon)) {
                map.setView([lat, lon], 12, {animate:true});
            }
        } else {
            alert('Municipio no encontrado o sin coordenadas.');
        }
    });
});

// Función para convertir fechas tipo '05 de Octubre de 2025' a '2025-10-05'
function fechaTextoAISO(fechaTexto) {
    // Ejemplo: '05 de Octubre de 2025' o '5 de Octubre de 2025' → '2025-10-05'
    if (!fechaTexto) return '';
    const meses = {
        'enero': '01', 'febrero': '02', 'marzo': '03', 'abril': '04', 'mayo': '05', 'junio': '06',
        'julio': '07', 'agosto': '08', 'septiembre': '09', 'octubre': '10', 'noviembre': '11', 'diciembre': '12'
    };
    const partes = fechaTexto.toLowerCase().match(/(\d{1,2}) de ([a-záéíóú]+) de (\d{4})/);
    if (!partes) return '';
    const dia = partes[1].padStart(2, '0');
    const mes = meses[partes[2]] || '01';
    const año = partes[3];
    return `${año}-${mes}-${dia}`;
}

// Función para normalizar la fecha del registro (asume formato YYYY-MM-DD)
function normalizeDate(row) {
    // Si la fecha ya está en formato ISO, úsala. Si no, conviértela.
    const fechaRaw = row.Fecha || row.fecha || '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(fechaRaw)) return fechaRaw;
    return fechaTextoAISO(fechaRaw);
}

// Función para crear el marcador
function createMarker(row) {
    const lat = parseFloat(row.latitud || row.Latitud);
    const lon = parseFloat(row.longitud || row.Longitud);
    if(isNaN(lat) || isNaN(lon)) return null;
    // Determinar tipo de clima usando columnas numéricas
    let kind = 'cloud';
    // Usar Cielo_Despejado_Num para icono de sol y nube con sol
    const cieloDespejado = parseFloat(row.Cielo_Despejado_Num || '');
    // Sol si cielo despejado > 60%
    if(!isNaN(cieloDespejado) && cieloDespejado > 60) {
        kind = 'sun';
    }
    // Nube con sol si cielo despejado <= 40%
    else if(!isNaN(cieloDespejado) && cieloDespejado <= 40) {
        kind = 'cloud-sun';
    }
    // Lógica para Chance_de_Lluvia
    const chanceLluvia = parseFloat(row.Chance_de_Lluvia_Num || row.Chance_de_Lluvia || '');
    if(!isNaN(chanceLluvia)) {
        if(chanceLluvia > 60) {
            kind = 'rain'; // Nube con lluvia
        } else if(chanceLluvia > 40 && chanceLluvia <= 60) {
            kind = 'cloud'; // Nube sola
        }
    }
    const cls = `custom-marker ${kind} ${kind}-icon`;
    let emoji;
    if(kind==='sun') emoji = '☀️';
    else if(kind==='rain') emoji = '🌧️';
    else if(kind==='cloud-sun') emoji = '⛅';
    else emoji = '☁️';
    const outlineClass = window.getCurrentMarkerOutline ? window.getCurrentMarkerOutline() : 'outline-dark';
    const html = `<div class="custom-marker ${cls} ${outlineClass}" title="${row.Municipio||row.municipio||''}"><span class="${kind}-icon">${emoji}</span></div>`;
    const icon = L.divIcon({className:'',html,iconSize:[80,80],iconAnchor:[40,40]});

    // Popup con la misma estructura anterior, usando nuevas columnas
    const climaText = row["¿Qué temperatura me espera hoy? 🌦"] || row["temperatura hoy"] || '—';
    const cieloText = row["¿El cielo está despejado o de mal humor? ☁"] || row["Como_Esta_el_Cielo"] || '—';
    const paraguasText = row["¿Se viene la lluvia o salgo sin paraguas? 🌧"] || row["Chance_de_Lluvia"] || '';
    const valeLaPenaIr = row["¿Vale la pena salir o mejor me quedo en casa? 🏠✨"] || row["VALE_LA_PENA_IR"] || '—';
    const popupHtml = `
    <div style="min-width:200px">
    <h3 style="margin:0 0 6px 0">${row.Municipio||row.municipio||''}</h3>
    <p style="margin:6px 0"><strong>¿Qué temperatura me espera hoy?</strong> ${climaText}</p>
    <p style="margin:6px 0"><strong>¿cielo despejado o de mal humor?</strong> ${cieloText}</p>
    <p style="margin:6px 0"><strong>¿Paraguas?</strong> ${paraguasText}</p>
    <h4 style="margin:10px 0 4px 0">¿Voy o me quedo en casa?</h4>
    <p style="margin:6px 0">${valeLaPenaIr}</p>
    <hr/>
    </div>
    `;
    const marker = L.marker([lat,lon],{icon}).bindPopup(popupHtml);
    return marker;
}

// Función para extraer temperatura promedio de texto
function avgTempFromText(txt) {
    // Busca números en el texto
    const matches = txt.match(/(\d{1,2}(?:\.\d+)?)/g);
    if(!matches) return null;
    const nums = matches.map(Number).filter(n=>!isNaN(n));
    if(nums.length===0) return null;
    return Math.round((nums.reduce((a,b)=>a+b,0)/nums.length)*10)/10;
}


function renderMarkersForDate(dateStr){
markersLayer.clearLayers();
const filtered = rawData.filter(r=>normalizeDate(r) === dateStr);
currentFiltered = filtered;


filtered.forEach(r=>{
const m = createMarker(r);
if(m) markersLayer.addLayer(m);
});


// centrar mapa si hay points
if(filtered.length>0){
const group = L.featureGroup(filtered.map(r=>L.marker([parseFloat(r.latitud),parseFloat(r.longitud)])));
try{ map.fitBounds(group.getBounds(),{maxZoom:11,padding:[40,40]}); }catch(e){}
}


// actualizar resumen
updateSummary(filtered, dateStr);
}


function updateSummary(data, dateStr){
    const s = document.getElementById('infoResumen');
    if(!Array.isArray(data) || data.length===0){
        s.innerHTML = `No hay datos para <strong>${dateStr}</strong>`;
        return;
    }
    // Calcular temperatura promedio usando Temp Minima y Temp Media
    const temps = data.map(r => {
        const tmin = parseFloat(r["Temp Minima"]);
        const tmed = parseFloat(r["Temp Media"]);
        if(!isNaN(tmin) && !isNaN(tmed)) return (tmin + tmed) / 2;
        if(!isNaN(tmed)) return tmed;
        if(!isNaN(tmin)) return tmin;
        return null;
    }).filter(v => v !== null);
    const avg = temps.length ? Math.round((temps.reduce((a,b)=>a+b,0)/temps.length)*10)/10 : '—';
    // porcentaje lluvia (>60% chance)
    const rainCount = data.filter(r => {
        const val = parseFloat(r.Chance_de_Lluvia_Num || r.Chance_de_Lluvia || '');
        return !isNaN(val) && val > 60;
    }).length;

    s.innerHTML = `
    <div>Fecha: <strong>${dateStr}</strong></div>
    <div>Municipios en la vista: <strong>${data.length}</strong></div>
    <div>Temperatura promedio: <strong>${avg} °C</strong></div>
    <div>Municipios con &gt;60% lluvia: <strong>${rainCount}</strong></div>
    `;
}
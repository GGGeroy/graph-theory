"use strict";

const rad = x => x * Math.PI / 180;
const deg = x => x * 180 / Math.PI;
const R = 6371.0088;

// Центральный угол между двумя точками [широта, долгота].
function angle(p, q) {
  const [f, l] = p.map(rad), [g, m] = q.map(rad);
  const a = Math.sin((g-f)/2)**2
          + Math.cos(f)*Math.cos(g)*Math.sin((m-l)/2)**2;
  const h = Math.min(1, Math.max(0, a));
  return 2*Math.atan2(Math.sqrt(h), Math.sqrt(1-h));
}

function unitVector([lat, lon]) {
  const f = rad(lat), l = rad(lon);
  return [Math.cos(f)*Math.cos(l), Math.cos(f)*Math.sin(l), Math.sin(f)];
}

// Сферическая интерполяция: точки лежат в плоскости большого круга,
// а не на прямой между экранными координатами.
function greatCircle(p, q) {
  const omega = angle(p, q);
  if (omega < 1e-12) return [p.slice()];

  const a = unitVector(p), b = unitVector(q);
  const steps = Math.max(16, Math.ceil(deg(omega) * 2));
  const points = [];
  let previousLon = p[1];

  // У региональных центров из базы нет взаимно антиподальных пар.
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = Math.sin((1-t)*omega) / Math.sin(omega);
    const v = Math.sin(t*omega) / Math.sin(omega);
    const [x,y,z] = a.map((k,j) => u*k + v*b[j]);
    const lat = deg(Math.atan2(z, Math.hypot(x,y)));
    let lon = deg(Math.atan2(y,x));

    // Не тянем линию через весь экран при переходе через 180°.
    while (lon - previousLon > 180) lon -= 360;
    while (lon - previousLon < -180) lon += 360;
    points.push([lat,lon]);
    previousLon = lon;
  }
  return points;
}

async function readJSON(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.json();
}

let map, route, loaded = false, loading = false;

async function showMap() {
  const box = document.getElementById("map");
  if (!box || !box.closest("section.present")) return;
  if (loaded) {
    map.invalidateSize();
    return;
  }
  if (loading) return;
  loading = true;
  const result = document.getElementById("result");

  try {
    const [records, land] = await Promise.all([
      readJSON("data/cities.json"),
      readJSON("data/land.geojson")
    ]);

    // Поддерживаются в том числе строковые координаты из примера преподавателя.
    const cities = records.map(c => ({
      name: c.city,
      p: [Number(c.latitude), Number(c.longitude)]
    })).sort((a,b) => a.name.localeCompare(b.name, "ru"));

    if (!cities.length || cities.some(c =>
      !c.name || !c.p.every(Number.isFinite) ||
      Math.abs(c.p[0]) > 90 || Math.abs(c.p[1]) > 180
    )) throw new Error("Проверьте названия и координаты в data/cities.json");

    const start = document.getElementById("start");
    const finish = document.getElementById("finish");
    for (const select of [start, finish]) {
      select.replaceChildren();
      cities.forEach((c,i) => select.add(new Option(c.name, String(i))));
    }

    const indexOf = name => Math.max(0, cities.findIndex(c => c.name === name));
    start.value = String(indexOf("Москва"));
    finish.value = String(indexOf("Владивосток"));

    map = L.map(box, {
      minZoom: 1, maxZoom: 10, scrollWheelZoom: false,
      zoomSnap: 0.25, attributionControl: true
    }).setView([60,90], 2);

    // Три копии суши: подложка остаётся под дугой и за линией перемены дат.
    for (const offset of [-360, 0, 360]) {
      L.geoJSON(land, {
        interactive: false,
        coordsToLatLng: ([lon,lat]) => L.latLng(lat, lon + offset),
        style: {
          color: "#73968b", weight: 1,
          fillColor: "#e5edcf", fillOpacity: 1
        }
      }).addTo(map);
    }
    map.attributionControl.addAttribution("Суша: Natural Earth");
    route = L.layerGroup().addTo(map);

    function marker(position, name, color) {
      const text = document.createElement("span");
      text.textContent = name;
      L.circleMarker(position, {
        radius: 7, color: "#fff", weight: 2,
        fillColor: color, fillOpacity: 1
      }).bindTooltip(text, {direction:"top"}).addTo(route);
    }

    function draw() {
      const a = cities[Number(start.value)];
      const b = cities[Number(finish.value)];
      const points = greatCircle(a.p,b.p);
      const km = R * angle(a.p,b.p);
      route.clearLayers();
      map.invalidateSize();

      if (points.length === 1) {
        marker(a.p, a.name, "#145c88");
        map.setView(a.p, 5);
      } else {
        L.polyline(points, {
          color:"#b52e28", weight:4, opacity:0.95, smoothFactor:0
        }).addTo(route);
        marker(points[0], a.name, "#145c88");
        marker(points[points.length-1], b.name, "#9d2424");
        map.fitBounds(L.latLngBounds(points), {
          padding:[30,30], maxZoom:7, animate:false
        });
      }
      result.textContent = `${km.toLocaleString("ru-RU", {
        maximumFractionDigits:1
      })} км`;
    }

    document.getElementById("go").addEventListener("click", draw);
    // Reveal масштабирует HTML-слайды. Карта служит для показа маршрута:
    // границы маршрута подбираются самой программой при нажатии кнопки.
    draw();
    loaded = true;
  } catch (e) {
    result.textContent = "Не удалось открыть карту: " + e.message;
    console.error(e);
  } finally {
    loading = false;
  }
}

Reveal.initialize({
  width: 1100, height: 700, margin: 0.06,
  hash: true, controls: true, slideNumber: "c/t",
  transition: "none", center: true,
  plugins: [RevealMarkdown, RevealMenu],
  menu: {
    side: "left", numbers: true, hideMissingTitles: false,
    openButton: false, keyboard: true, loadIcons: false,
    themes: false, transitions: false
  }
}).then(() => {
  document.getElementById("menu-button").onclick =
    () => Reveal.getPlugin("menu").open();
  Reveal.on("slidechanged", () => requestAnimationFrame(showMap));
  requestAnimationFrame(showMap);
});
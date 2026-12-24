globalThis.TrainMap = (() => {
  "use strict";
  const sites = {
    pollanki: {crossing:[50.020314,20.037328], label:"Przejazd nr 1 na Półłankach", line:"Linia 91"},
    drozdzownia: {crossing:[50.0110811,20.0352466], label:"Przejazd na ul. Lipowskiego", line:"SKA1"}
  };

  // Track distances increase in the direction of this service, including on the
  // return journey. This is a route bearing, not a velocity from the receiver.
  function bearing(track, metres) {
    const i = track.findIndex(p => p[2] >= metres);
    const end = i < 0 ? track.length-1 : Math.max(1,i);
    const [lat,lon] = track[end-1], [lat2,lon2] = track[end];
    return Math.atan2((lon2-lon)*71500,(lat2-lat)*111200)*180/Math.PI;
  }

  // Keep the crossing fixed. Separate crowded train icons and connect each
  // displaced icon to its exact measurement with a leader line.
  function place(point, occupied, size) {
    const fits = ({x,y}) => x >= 23 && y >= 23 && x <= size.x-23 && y <= size.y-30 &&
      !(x < 65 && y < 112) && occupied.every(q => Math.hypot(x-q.x,y-q.y) >= 42);
    if (fits(point) || point.x < 0 || point.y < 0 || point.x > size.x || point.y > size.y) return point;
    for (const r of [45,66,90,116]) {
      for (let i=0; i<16; i++) {
        const angle = i*7*Math.PI/8;
        const p = {x:Math.round(point.x+r*Math.cos(angle)),y:Math.round(point.y+r*Math.sin(angle))};
        if (fits(p)) return p;
      }
    }
    return point;
  }

  function create() {
    const L = window.L;
    if (!L) return null;
    const $ = id => document.getElementById(id);
    const panel = $("rail-panel"), box = $("rail-map"), dialog = $("rail-dialog");
    const detail = $("map-detail");
    const markers = new Map();
    let site, crossing, gate;
    let map, path, activeTrack, overview, points = [], view = "all", selected = null, lastFrame;
    let missingTiles = false, loading = false, framing = false;
    const icon = type => L.divIcon({
      className:"rail-icon "+type, iconSize:[42,42], iconAnchor:[21,21],
      html:'<span class="rail-lead"></span><span class="rail-symbol"><svg aria-hidden="true"><use href="#'+type+'"/></svg></span>'
    });
    const coordinates = p => [p.lat,p.lon];
    const current = () => points.find(p => p.train.key === selected);

    function layout() {
      if (!map || panel.hidden || !box.clientWidth) return;
      const occupied = [map.latLngToContainerPoint(crossing)];
      const size = map.getSize();
      for (const p of points) {
        const marker = markers.get(p.train.key);
        const el = marker?.getElement();
        if (!el) continue;
        const at = map.latLngToContainerPoint(marker.getLatLng());
        const pos = place(at,occupied,size);
        occupied.push(pos);
        const dx = at.x-pos.x, dy = at.y-pos.y;
        el.style.marginLeft = (-21-dx)+"px";
        el.style.marginTop = (-21-dy)+"px";
        const line = el.querySelector(".rail-lead");
        line.hidden = !dx && !dy;
        line.style.width = Math.hypot(dx,dy)+"px";
        line.style.transform = "rotate("+Math.atan2(dy,dx)+"rad)";
      }
    }

    function accessibleMarker(position,type,action) {
      const marker = L.marker(position,{icon:icon(type)}).addTo(map).on("click",action);
      marker.getElement().addEventListener("keydown",event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          event.stopPropagation();
          action();
        }
      });
      return marker;
    }

    function initialize() {
      map = L.map(box,{
        zoomControl:false, attributionControl:false, minZoom:6, maxZoom:18, zoomSnap:0.25,
        scrollWheelZoom:false, preferCanvas:true, zoomAnimation:false, fadeAnimation:false,
        maxBounds:[[49.25,18.8],[50.8,21.3]], maxBoundsViscosity:1
      });
      L.control.zoom({zoomInTitle:"Przybliż",zoomOutTitle:"Oddal"}).addTo(map);
      L.control.attribution({prefix:false}).addTo(map)
        .addAttribution('© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>');
      frame(true);
      // Only request tiles for the visible map. They are never precached by sw.js.
      if (location.protocol !== "file:") {
        const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{
          maxZoom:18, updateWhenIdle:true, keepBuffer:1
        });
        tiles.on("tileerror",() => { missingTiles = true; });
        tiles.on("load",() => {
          box.classList.toggle("no-tiles",missingTiles && !box.querySelector(".leaflet-tile-loaded"));
          missingTiles = false;
        });
        tiles.addTo(map);
      } else box.classList.add("no-tiles");
      const halo = L.polyline([],{color:"white",weight:7,opacity:0.95,interactive:false}).addTo(map);
      const route = L.polyline([],{color:"#246a94",weight:4,opacity:0.9,interactive:false}).addTo(map);
      path = latlngs => { halo.setLatLngs(latlngs); route.setLatLngs(latlngs); };
      gate = accessibleMarker(crossing,"barrier",() => change("crossing")).setZIndexOffset(1000);
      map.on("moveend zoomend",layout);
      map.on("dragstart zoomstart",() => {
        if (framing) return;
        view = "manual";
        updateControls();
      });
      new ResizeObserver(() => {
        if (!panel.hidden && box.clientWidth) {
          map.invalidateSize({pan:false,animate:false});
          frame(true);
        }
      }).observe(box);
    }

    function frame(force) {
      if (!map || panel.hidden) return;
      const target = current();
      const bounds = points.length ? [crossing,...points.map(coordinates)] : overview.map(([lat,lon])=>[lat,lon]);
      const key = JSON.stringify([view,view === "train" && target ? coordinates(target) : bounds]);
      if (force || key !== lastFrame) {
        framing = true;
        try {
          if (view === "crossing") map.setView(crossing,16,{animate:false});
          if (view === "train" && target) map.setView(coordinates(target),15,{animate:false});
          if (view === "all") map.fitBounds(bounds,{
            paddingTopLeft:[68,40], paddingBottomRight:[34,56], maxZoom:15, animate:false
          });
          lastFrame = key;
        } finally { framing = false; }
      }
      layout();
    }

    function updateControls() {
      $("all-points").querySelector("span").textContent = points.length ? "Wszystkie" : "Trasa";
      $("all-points").setAttribute("aria-pressed",view === "all");
      $("at-crossing").setAttribute("aria-pressed",view === "crossing");
      for (const p of points) {
        const active = p.train.key === selected;
        p.row.setAttribute("aria-pressed",active);
        const marker = markers.get(p.train.key);
        marker.setZIndexOffset(active ? 1500 : 0);
        marker.getElement().setAttribute("aria-pressed",active);
      }
      const p = current();
      detail.replaceChildren();
      if (p) {
        const name = document.createElement("strong");
        name.textContent = p.train.route+" "+p.train.number+" → "+p.train.to;
        const link = document.createElement("a");
        link.href = p.href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "Google Maps ↗";
        detail.append(name,p.where+" · "+Planner.clock(p.stamp)+(p.older ? " · starszy pomiar" : "")+" ",link);
      } else if (!points.length) {
        detail.textContent = loading ? "Sprawdzam pozycje…" : "Brak pomiarów z ostatnich 5 minut. Widać tylko trasę i przejazd.";
      } else {
        detail.textContent = view === "crossing" ? site.label+" · stan szlabanów nieznany" :
          "Ostatni pomiar o "+Planner.clock(Math.max(...points.map(p=>p.stamp)))+". "+
          (points.some(p=>p.older) ? "Pomarańczowe ikony oznaczają pomiary starsze niż 90 s." :
            "Dotknij pociągu, aby sprawdzić szczegóły.");
      }
    }

    function change(next, key = null) {
      selected = key;
      view = next;
      updateControls();
      frame(true);
    }

    function update(next, track, pending, locationId) {
      points = next;
      overview = track;
      loading = pending;
      panel.hidden = !overview;
      if (!overview) {
        if (dialog.open) dialog.close();
        for (const marker of markers.values()) marker.remove();
        markers.clear();
        view = "all";
        selected = lastFrame = null;
        return;
      }
      if (site !== sites[locationId]) {
        site = sites[locationId];
        crossing = site.crossing;
        selected = lastFrame = null;
        view = "all";
        $("rail-title").textContent = "Mapa · "+site.line;
        box.setAttribute("aria-label",site.label+" i ostatnie pozycje pociągów");
        dialog.setAttribute("aria-label","Powiększona mapa · "+site.line);
        if (!map) initialize();
        else gate.setLatLng(crossing);
        gate.getElement().title = site.label;
        gate.getElement().setAttribute("aria-label",site.label);
      }
      map.invalidateSize({pan:false,animate:false});
      if (selected && !current()) {
        selected = null;
        view = "all";
      }
      const tracks = [...new Set([overview,...points.map(p => p.train.track)])];
      if (!activeTrack || tracks.length !== activeTrack.length || tracks.some(t => !activeTrack.includes(t))) {
        path(tracks.map(track => track.map(([lat,lon])=>[lat,lon])));
        activeTrack = tracks;
      }
      for (const [key,marker] of markers) {
        if (!points.some(p=>p.train.key===key)) {
          marker.remove();
          markers.delete(key);
        }
      }
      for (const p of points) {
        const key = p.train.key;
        let marker = markers.get(key);
        if (!marker) {
          marker = accessibleMarker(coordinates(p),"train",() => change("train",key));
          markers.set(key,marker);
        } else marker.setLatLng(coordinates(p));
        const el = marker.getElement();
        el.classList.toggle("older",p.older);
        el.title = p.train.route+" "+p.train.number+" → "+p.train.to+" · "+p.where+" · "+Planner.clock(p.stamp)+
          (p.older ? " · starszy pomiar" : "");
        el.setAttribute("aria-label",el.title);
        el.style.setProperty("--bearing",bearing(p.train.track,p.metres)+"deg");
      }
      updateControls();
      frame(false);
    }

    $("all-points").onclick = () => change("all");
    $("at-crossing").onclick = () => change("crossing");
    $("expand-map").onclick = () => {
      $("expand-map").hidden = true;
      $("close-map").hidden = false;
      dialog.append(panel);
      dialog.showModal();
      $("close-map").focus({preventScroll:true});
    };
    $("close-map").onclick = () => dialog.close();
    dialog.onclose = () => {
      $("rail-slot").append(panel);
      $("expand-map").hidden = false;
      $("close-map").hidden = true;
      if (!panel.hidden) $("expand-map").focus({preventScroll:true});
    };
    function select(key) {
      change("train",key);
      if (panel.getBoundingClientRect().top < 0 || panel.getBoundingClientRect().bottom > innerHeight)
        panel.scrollIntoView({block:"center"});
    }
    return { update,select };
  }
  return {create, bearing, place};
})();

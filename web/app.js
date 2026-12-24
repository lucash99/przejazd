(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const { date, hm, clock, minute, fresh, fromLocal, unpack, predict, segments, plan } = Planner;
  const now = () => Math.floor(Date.now()/1000);
  let data = window.POLLANKI;
  const dayLabel = (t, year = false) => date(t).split("-").reverse().slice(0, year ? 3 : 2).join(".");
  const lineLabels = { "91": "Linia 91", "100": "Linia 100", bocznica: "Bocznica", "109": "Linia 109" };
  const printedDate = iso => {
    const t = Date.parse(iso)/1000;
    return dayLabel(t, true) + " o " + hm(t);
  };
  const node = (tag, cls, value) => {
    const el = document.createElement(tag);
    el.className = cls;
    if (value != null) el.textContent = value;
    return el;
  };
  const railMap = window.TrainMap?.create();

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  if (!data?.trips?.length) {
    $("departure").textContent = "Brak rozkładu";
    $("departure").className = "unavailable";
    $("stamp").textContent = "Nie wczytano danych";
    $("status").textContent = "Brak danych";
    $("refresh").onclick = () => location.reload();
    $("warning").hidden = false;
    $("warning").textContent = "Nie udało się wczytać rozkładu. Sprawdź połączenie i odśwież stronę.";
    document.querySelectorAll("button:not(#refresh):not([data-open=about]):not([data-close])").forEach(b => b.disabled = true);
    document.querySelectorAll("[data-open=about]").forEach(b => b.onclick = () => $("about").showModal());
    $("about").querySelector("button").onclick = () => $("about").close();
    return;
  }

  const readSetting = key => {
    try { return localStorage.getItem(key); } catch { return null; }
  };
  const remember = (key,value) => {
    try { localStorage.setItem(key,value); } catch {}
  };
  const siteKey = "przejazdy.site.v1";
  const travelKey = () => site + ".travel.v1";
  const fromHash = () => ["drozdzownia","pollanki"].find(s => location.hash === "#"+s);
  let site, trips, ids, positionIds, overview;
  const isDrozdzownia = () => site === "drozdzownia";
  let timetableCheck = now();
  let travel = 5, selected = null, hours = 1, live = null, fetching = false;
  let vehicles = null, readingPositions = false, positionsChecked = 0, positionsUntil = Infinity;
  let proximity = false, forecastEnd = null, updatesUntil = Infinity;
  let lastAttempt = 0, lastMinute = 0, lastFresh = false;
  let feedback = "", feedbackTimer;
  let predictions = [];
  let predictedFrom, predictedMinute;

  function indexTimetable() {
    const all = data.trips.concat(data.drozdzownia || []);
    ids = new Set(all.map(t => t[0]));
    positionIds = new Set(all.filter(t => data.tracks?.[t[9]]).map(t => t[0]));
    trips = unpack(data,site);
    overview = trips.reduce((best,t) => t.track?.length > best.length ? t.track : best, []);
    // With no readings show the local section, not the whole intercity route.
    if (!isDrozdzownia()) overview = overview.filter(p => Math.abs(p[2]) <= 5000);
    predictedMinute = undefined;
  }

  function selectSite(value) {
    site = value === "drozdzownia" ? value : "pollanki";
    const stored = readSetting(travelKey());
    travel = stored != null && Number.isInteger(+stored) && +stored >= 0 && +stored <= 180 ? +stored : 5;
    for (const name of ["pollanki","drozdzownia"]) {
      $("site-"+name).setAttribute("aria-pressed",name === site);
      $(name+"-card").hidden = name !== site;
    }
    $("travel-site").textContent = isDrozdzownia() ? "do przejazdu na ul. Lipowskiego" : "do przejazdu nr 1 na Półłankach";
    $("all-title").textContent = isDrozdzownia() ? "Pociągi na Lipowskiego" : "Pociągi na Półłankach";
    $("trains-subtitle").textContent = isDrozdzownia() ? "Szacowane godziny przejazdu przez ul. Lipowskiego" :
      "Szacowane godziny przejazdu przez Półłanki";
    remember(siteKey,site);
    showFeedback("");
    indexTimetable();
    const card = $(site+"-card");
    card.querySelector(".subtitle").after($("observations"));
    $("positions-title").textContent = isDrozdzownia() ? "Ostatnie pozycje SKA1" : "Ostatnie pozycje · linia 91";
    render();
  }

  function showSource(time) {
    const earliest = selected ?? minute(time);
    const start = earliest + travel*60;
    const connected = fresh(live?.stamp, time);
    const {total,matched,current} = Planner.coverage(predictions,earliest,forecastEnd ?? earliest,time);
    const older = matched > current;
    const age = !older ? "Do 90 s" : current ? "Część ponad 90 s" : "Ponad 90 s";
    const source = $("source");
    source.classList.toggle("live", Boolean(matched || proximity));
    source.classList.toggle("older",older);
    source.classList.toggle("busy", fetching);
    $("refresh").disabled = fetching;
    $("status").textContent = matched ? "Aktualizacje "+matched+"/"+total :
      proximity ? "Rozkład i pozycja" : "Tylko rozkład";
    $("stamp").textContent = fetching ? "Sprawdzam dane…" : feedback ? feedback :
      !navigator.onLine ? "Tryb offline" :
      matched ? age + " · " + clock(live.stamp) :
      proximity ? "Pomiar przy torach" :
      start > time + 3*3600 ? "Planowany wyjazd" :
      !connected ? "Brak świeżych danych" : total ? "Aktualizacje 0/"+total : "Brak kursów w prognozie";
    $("validity").textContent = "Rozkład od " + dayLabel(data.fromTime, true) + " do " +
      dayLabel(data.until-1, true) + ". Utworzony " + printedDate(data.version) +
      ", pobrany " + printedDate(data.obtained) + "." +
      (live ? " Aktualizacje kursów z " + dayLabel(live.stamp, true) + " z godz. " +
        clock(live.stamp) + ", pobrane o " + clock(live.obtained) + "." : "");
  }

  function trainRow(t, base) {
    const row = node("div", "train-row");
    const symbol = node("span", "train-symbol" + (t.right - t.left > 300 ? " fast" : ""));
    symbol.innerHTML = '<svg aria-hidden="true"><use href="#train"/></svg>';
    const destination = node("div", "destination");
    const lineInfo = ["91","109"].includes(t.line) ? "" : " · " + lineLabels[t.line];
    destination.append(node("strong", "", t.to), node("small", "", t.route + " " + t.number + lineInfo));
    const time = node("div", "prediction", hm(t.centre));
    const delta = Math.round(t.adjustment/60);
    row.append(symbol, destination);
    if (t.matched && delta !== 0) {
      row.append(node("span", "tag late", (delta > 0 ? "+" : "−") + Math.abs(delta) + " min"));
    }
    const older = t.matched && !Planner.recent(t.updated,now());
    const source = older ? "Starsze dane" : t.matched ? "Z aktualizacji" : "Z rozkładu";
    const label = node("small", older ? "older" : "", date(t.centre) !== base ? dayLabel(t.centre) : source);
    if (t.matched) label.title = "Aktualizacja z "+clock(t.updated);
    time.append(label);
    row.append(time);
    return row;
  }

  function showAll() {
    const day = $("day").value;
    if (!$("day").checkValidity() || !day) {
      $("total").textContent = "Wybierz dzień z dostępnego zakresu.";
      $("all-trains").replaceChildren();
      return;
    }
    const list = predictions.filter(t => date(t.centre) === day);
    $("total").textContent = "Liczba kursów w prognozie na ten dzień: " + list.length;
    $("all-trains").replaceChildren(...list.map(t => trainRow(t,day)));
  }

  function showPositions(points, time) {
    positionsUntil = Infinity;
    $("observations").hidden = selected != null || !overview.length || time >= data.until;
    const list = $("locations-list");
    const activeRow = document.activeElement?.closest(".observation")?.dataset.trip;
    list.replaceChildren();
    const showMap = Boolean(!$("observations").hidden && navigator.onLine && railMap);
    const markers = [];
    for (const p of points) {
      const age = time-p.stamp;
      for (const limit of [60,Planner.recentAge+1,120,180,240,300,Planner.maxAge+1]) {
        if (age < limit) positionsUntil = Math.min(positionsUntil, p.stamp + limit);
      }
      if ($("observations").hidden) continue;
      const row = node(showMap ? "button" : "a","observation");
      const older = !Planner.recent(p.stamp,time);
      row.classList.toggle("older",older);
      row.dataset.trip = p.train.key;
      const href = "https://www.google.com/maps/search/?api=1&query=" + p.lat.toFixed(6) + "%2C" + p.lon.toFixed(6);
      if (showMap) {
        row.onclick = () => railMap.select(p.train.key);
      } else {
        row.href = href;
        row.target = "_blank";
        row.rel = "noopener noreferrer";
      }
      const metres = Math.abs(p.metres);
      const distance = metres < 1000 ? Math.round(metres/50)*50 + " m" :
        (metres/1000).toFixed(1).replace(".",",") + " km";
      const where = metres <= 100 ? "Przy przejeździe" : distance + (p.metres < 0 ? " przed" : " za") + " przejazdem";
      const info = node("span","destination");
      info.append(node("strong","",where),node("small","",p.train.route+" "+p.train.number+" → "+p.train.to));
      const measured = node("span","measured",clock(p.stamp));
      measured.append(node("small","",age < 60 ? "przed chwilą" : !older ? "do 90 s" :
        age < 120 ? "ponad 90 s" : Math.floor(age/60)+" min temu"));
      const pin = node("span","position-icon");
      pin.innerHTML = '<svg aria-hidden="true"><use href="#pin"/></svg>';
      row.append(pin,info,measured);
      list.append(row);
      if (activeRow === p.train.key) row.focus({preventScroll:true});
      markers.push({...p,where,href,row,older});
    }
    $("crossing-diagram").hidden = showMap;
    if (!isDrozdzownia() && !showMap) $("pollanki-diagram").open = true;
    $("positions-table").hidden = showMap && !points.length;
    railMap?.update(markers,showMap ? overview : null,readingPositions,site);
    if ($("observations").hidden) return;
    if (!points.length) list.append(node("p","empty",readingPositions ? "Sprawdzam pozycje…" :
      "Brak pozycji z ostatnich 5 minut. Prognoza nadal korzysta z dostępnych godzin kursów."));
  }

  function chart(result, traffic) {
    const wrap = $("timeline");
    wrap.replaceChildren();
    $("hour").setAttribute("aria-pressed", hours === 1);
    $("two").setAttribute("aria-pressed", hours === 2);
    $("two").disabled = !result || result.start+3600 >= data.until-300;
    $("alternatives").hidden = !result;
    if (!result) {
      wrap.append(node("p","empty","Brak prognozy dla wybranego czasu."));
      return;
    }
    const { arrival, gaps } = result;
    // The chart starts at departure time. The planner searches from the first possible arrival.
    const start = result.start - travel*60;
    const end = Math.min(start + hours*3600, result.end);
    const options = $("options");
    options.replaceChildren();
    const addRow = items => {
      const row = node("div","option");
      row.append(...items.map(value => node("span","",value)));
      options.append(row);
    };
    if (gaps.length) {
      addRow(["Wyjazd", "Przy torach", "Spokojniej do"]);
      for (const gap of gaps) addRow([hm(gap.target-travel*60),hm(gap.target),hm(gap.end)]);
    } else {
      options.append(node("p","empty","Brak przerw trwających co najmniej 3 minuty."));
    }
    const pct = sec => 100*(sec-start)/(end-start);
    const meter = node("div","meter"), bands = node("div","bands"), ticks = node("div","ticks");
    const description = [];
    for (const b of segments(traffic,start,end)) {
      const strip = node("span", b.trains.length ? "risk" : "");
      strip.style.width = (pct(b.end)-pct(b.start))+"%";
      strip.title = hm(b.start)+"–"+hm(b.end)+(b.trains.length ? " możliwy postój" : " spokojniej");
      description.push(strip.title);
      bands.append(strip);
    }
    meter.append(bands,ticks);
    meter.setAttribute("role","img");
    meter.setAttribute("aria-label",description.join(". "));
    const axis = node("div","axis");
    for (let n=0; n<=4; n++) {
      if (n>0 && n<4) ticks.append(node("i",""));
      axis.append(node("span","",hm(start+Math.round((end-start)/240*n)*60)));
    }
    const labels = node("div","chart-times");
    labels.append(node("b","chart-start",(selected == null ? "Teraz " : "Od ") + hm(start)));
    if (arrival != null) {
      const label = "Przy torach " + hm(arrival);
      if (arrival <= end) {
        const pointer = node("span","pointer");
        pointer.style.left = pct(arrival)+"%";
        meter.append(pointer);
        labels.append(node("span","chart-arrival",label));
      } else {
        labels.append(node("span","",label+" (poza osią)"));
      }
    }
    wrap.append(labels,meter,axis);
  }

  function render() {
    const time = now();
    if (selected !== null && selected < minute(time)) selected = null;
    const earliest = selected ?? minute(time);
    const start = earliest + travel*60;
    lastMinute = minute(time);
    lastFresh = fresh(live?.stamp, time);
    const report = lastFresh ? live : null;
    if (predictedFrom !== report || predictedMinute !== lastMinute || time >= updatesUntil) {
      predictions = predict(trips, report, time);
      predictedFrom = report;
      predictedMinute = lastMinute;
      updatesUntil = Planner.nextUpdateChange(report,time);
    }
    if (start+3600>=data.until-300) hours=1;
    const points = Planner.locate(predictions,vehicles,time);
    showPositions(points,time);
    const traffic = Planner.withApproaches(predictions,points,time);
    const result = trips.length ? plan(traffic, data, earliest, travel, hours) : null;
    forecastEnd = result?.end ?? null;
    proximity = Boolean(result) && traffic.slice(predictions.length).some(t => t.end > earliest);
    $("proximity").hidden = !proximity;
    $("earliest").textContent = selected == null ? "Teraz" :
      (date(selected) === date(time) ? "Dziś " : dayLabel(selected) + " · ") + hm(selected);
    $("duration").textContent = travel+" min";
    $("less").disabled = travel === 0;
    $("more").disabled = travel >= 180;
    $("wait").hidden = !result?.gap;
    $("departure").classList.toggle("unavailable", !result?.gap);
    $("arrival").replaceChildren();
    $("label").textContent = result?.gap ? "Sugerowany wyjazd" : "Prognoza przejazdu";
    if (result?.gap) {
      const {arrival, leave, gap} = result;
      const delay = Math.round((leave-earliest)/60);
      $("departure").textContent = hm(leave);
      $("wait").textContent = selected != null ? (date(leave) !== date(time) ? dayLabel(leave) : "Dziś") :
        delay ? "za "+delay+" min" : "Teraz";
      $("arrival").append("Przy torach ok. ",node("b","",hm(arrival)));
      $("window").textContent = "Spokojniej do " + hm(gap.end);
    } else {
      $("departure").textContent = result ? "Duży ruch" : "Brak danych";
      $("arrival").textContent = result ? "Brak dłuższej przerwy" : "Poza rozkładem";
      $("window").textContent = result ? "Sprawdź późniejszy termin." : "Dane do "+dayLabel(data.until-1,true);
    }
    $("warning").hidden = false;
    if (!trips.length) {
      $("warning").textContent = "Brakuje rozkładu dla wybranego przejazdu. Odśwież stronę po połączeniu z internetem.";
    } else if (!result) {
      $("warning").textContent = time >= data.until ?
        "Rozkład wygasł. Połącz się z siecią i odśwież stronę. Jeśli to nie pomoże, sprawdź aktualizację w GitHub Actions." :
        "Nie ma wystarczających danych na tę godzinę. Zmień termin lub czas dojazdu.";
    } else if (time - Date.parse(data.version)/1000 > 3*86400) {
      $("warning").textContent = "Rozkład z "+dayLabel(Date.parse(data.version)/1000,true)+" może nie obejmować ostatnich zmian.";
    } else $("warning").hidden = true;
    const lines = new Set([isDrozdzownia() ? "109" : "91"]);
    for (const t of predictions) {
      if (result && t.end > earliest && t.start < result.end) lines.add(t.line);
    }
    $("range").textContent = (isDrozdzownia() ? "Linia 109 · ul. Lipowskiego" :
      [...lines].map(k => lineLabels[k]).join(", ") + " · Tylko pociągi pasażerskie") +
      (date(earliest) !== date(time) ? " · " + dayLabel(earliest) : "");
    $(site+"-card").querySelectorAll(".crossings .tag").forEach((tag,index) => {
      const active = Boolean(result) && lines.has(isDrozdzownia() ? "109" : ["91","100","bocznica"][index]);
      tag.classList.toggle("active",active);
      tag.textContent = active ? "Prognoza" : "Brak danych";
    });
    chart(result,traffic);
    const rows = result ? predictions.filter(t => t.centre>=minute(earliest) && t.centre<data.until).slice(0,4) : [];
    $("trains").replaceChildren(...rows.map(t => trainRow(t, date(time))));
    if (!rows.length) $("trains").append(node("p","empty","Brak kolejnych kursów w dostępnym rozkładzie."));
    if ($("trains-dialog").open) showAll();
    showSource(time);
  }

  // An installed web app can be suspended for days without a page reload.
  async function updateTimetable() {
    if (location.protocol === "file:" || !navigator.onLine || now()-timetableCheck < 21600) return;
    timetableCheck = now();
    try {
      const response = await fetch("./timetable.js", {cache:"no-cache"});
      if (!response.ok) return;
      const match = (await response.text()).match(/^window\.POLLANKI = (.+);\s*$/);
      if (!match) return;
      const updated = JSON.parse(match[1]);
      if (Date.parse(updated.version) <= Date.parse(data.version) || updated.until <= now()) return;
      if (!updated.trips?.length || !updated.drozdzownia?.length || !updated.tracks) return;
      data = updated;
      indexTimetable();
      render();
    } catch { /* Continue using the last complete schedule. */ }
  }

  async function refreshPositions() {
    if (readingPositions || !navigator.onLine || !positionIds.size || now() >= data.until) return;
    positionsChecked = now();
    readingPositions = true;
    try {
      const feed = await Realtime.loadPositions(positionIds);
      if (fresh(feed.stamp,now()) && (!vehicles || feed.stamp >= vehicles.stamp)) vehicles = feed;
    } catch { /* A missing position must not block trip updates. */ }
    finally {
      readingPositions = false;
      render();
    }
  }

  function showFeedback(message) {
    clearTimeout(feedbackTimer);
    feedback = message;
    if (message) feedbackTimer = setTimeout(() => {
      feedback = "";
      showSource(now());
    }, 6000);
  }

  async function refresh(manual = false) {
    if (fetching) return;
    const time = now();
    lastAttempt = time;
    showFeedback("");
    updateTimetable();
    if (!navigator.onLine || time >= data.until) {
      if (manual) showFeedback("Brak połączenia");
      render();
      return;
    }
    fetching = true;
    refreshPositions();
    showSource(time);
    try {
      const feed = await Realtime.load(ids);
      if (fresh(feed.stamp, now()) && (!live || feed.stamp >= live.stamp)) {
        live = {...feed, obtained: now()};
        if (manual) showFeedback("Sprawdzono o " + clock(live.obtained));
      } else if (manual) showFeedback("Brak nowych danych");
    } catch {
      if (manual) showFeedback("Błąd pobierania");
    }
    finally {
      fetching = false;
      render();
    }
  }

  function changeTravel(value) {
    travel = Math.max(0,Math.min(180,value));
    remember(travelKey(),String(travel));
    render();
  }

  document.querySelectorAll("[data-open]").forEach(b => b.onclick = () => {
    const dialog = $(b.dataset.open);
    const earliest = selected ?? now();
    if (dialog.id === "plan-dialog") {
      $("date").min = date(now());
      $("date").max = date(data.until-1);
      $("date").value = date(earliest);
      $("hour-input").value = hm(earliest);
      $("plan-error").hidden = true;
    } else if (dialog.id === "duration-dialog") {
      $("minutes").value = travel;
    } else if (dialog.id === "trains-dialog") {
      $("day").min = date(data.fromTime);
      $("day").max = date(data.until-1);
      $("day").value = date(Math.min(data.until-1,earliest));
      showAll();
      $("all-trains").scrollTop = 0;
    }
    dialog.showModal();
  });
  document.querySelectorAll("[data-close]").forEach(b => b.onclick = () => b.closest("dialog").close());
  document.querySelectorAll("dialog").forEach(dialog => dialog.onclick = e => {
    if (e.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) dialog.close();
  });
  $("duration-form").onsubmit = e => {
    e.preventDefault();
    changeTravel(+$("minutes").value);
    $("duration-dialog").close();
  };
  $("plan-form").onsubmit = e => {
    e.preventDefault();
    const t = fromLocal($("date").value,$("hour-input").value,now());
    if (t == null || t + travel*60 > data.until-480) {
      $("plan-error").hidden = false;
      $("plan-error").textContent = "Wybierz obecną lub późniejszą godzinę, dla której jest jeszcze dostępna prognoza.";
      return;
    }
    selected = t;
    $("plan-dialog").close();
    render();
  };
  $("now").onclick = () => { selected=null; $("plan-dialog").close(); render(); };
  $("day").onchange = () => { showAll(); $("all-trains").scrollTop=0; };
  $("refresh").onclick = () => now()>=data.until ? location.reload() : refresh(true);
  $("less").onclick = () => changeTravel(travel-1);
  $("more").onclick = () => changeTravel(travel+1);
  $("hour").onclick = () => { hours=1; render(); };
  $("two").onclick = () => { hours=2; render(); };
  for (const name of ["pollanki","drozdzownia"]) {
    $("site-"+name).onclick = () => {
      if (site === name) return;
      try { history.replaceState(null,"","#"+name); } catch { /* Local file preview. */ }
      selectSite(name);
    };
  }
  window.addEventListener("hashchange",() => selectSite(fromHash()));
  function tick() {
    if (document.hidden && lastAttempt) return;
    const time = now();
    $("time").textContent = clock(time);
    if (minute(time)!==lastMinute || fresh(live?.stamp,time)!==lastFresh || time>=positionsUntil || time>=updatesUntil) render();
    if (time-lastAttempt >= 60 || time<lastAttempt) refresh();
    else if (time-positionsChecked >= 30 || time<positionsChecked) refreshPositions();
  }
  window.addEventListener("online",() => refresh());
  window.addEventListener("offline",() => { showFeedback(""); render(); });
  document.addEventListener("visibilitychange",tick);
  selectSite(fromHash() ?? readSetting(siteKey));
  tick();
  setInterval(tick,1000);
})();

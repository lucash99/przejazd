(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const { date, hm, clock, minute, fresh, fromLocal, unpack, predict, segments, plan } = Planner;
  const now = () => Math.floor(Date.now()/1000);
  let data = window.POLLANKI;
  const dayLabel = (t, year = false) => date(t).split("-").reverse().slice(0, year ? 3 : 2).join(".");
  const lineLabels = { "91": "Linia 91", "100": "Linia 100", bocznica: "Bocznica" };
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

  let trips = unpack(data);
  let ids = new Set(trips.map(t => t.id));
  let timetableCheck = now();
  const key = "pollanki.travel.v1";
  let travel = 5, selected = null, hours = 1, live = null, fetching = false;
  let lastAttempt = 0, lastMinute = 0, lastFresh = false;
  let feedback = "", feedbackTimer;
  let predictions = [];
  let predictedFrom, predictedMinute;
  try {
    const stored = localStorage.getItem(key);
    if (stored != null && Number.isInteger(+stored) && +stored >= 0 && +stored <= 180) travel = +stored;
  } catch { /* The planner also works without storage. */ }

  function showSource(time) {
    const earliest = selected ?? minute(time);
    const start = earliest + travel*60;
    const connected = fresh(live?.stamp, time);
    const anyMatch = connected && predictions.some(t => t.matched && t.end > earliest && t.start < start + hours*3600);
    const source = $("source");
    source.classList.toggle("live", Boolean(anyMatch));
    source.classList.toggle("busy", fetching);
    $("refresh").disabled = fetching;
    $("status").textContent = anyMatch ? "Z opóźnieniami" : "Tylko rozkład";
    $("stamp").textContent = fetching ? "Sprawdzam dane…" : feedback ? feedback :
      !navigator.onLine ? "Tryb offline" :
      anyMatch ? "Dane z " + hm(live.stamp) :
      start > time + 3*3600 ? "Planowany wyjazd" :
      connected ? "Bez korekt w tym okresie" : "Brak świeżych danych";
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
    const lineInfo = t.line === "91" ? "" : " · " + lineLabels[t.line];
    destination.append(node("strong", "", t.to), node("small", "", t.route + " " + t.number + lineInfo));
    const time = node("div", "prediction", hm(t.centre));
    const delta = Math.round(t.adjustment/60);
    row.append(symbol, destination);
    if (t.matched && delta !== 0) {
      row.append(node("span", "tag late", (delta > 0 ? "+" : "−") + Math.abs(delta) + " min"));
    }
    const source = t.matched ? "Z aktualizacji" : "Z rozkładu";
    time.append(node("small", "", date(t.centre) !== base ? dayLabel(t.centre) : source));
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

  function chart(result) {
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
    for (const b of segments(predictions,start,end)) {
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
    if (predictedFrom !== report || predictedMinute !== lastMinute) {
      predictions = predict(trips, report, time);
      predictedFrom = report;
      predictedMinute = lastMinute;
    }
    if (start+3600>=data.until-300) hours=1;
    const result = plan(predictions, data, earliest, travel, hours);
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
    if (!result) {
      $("warning").textContent = time >= data.until ?
        "Rozkład wygasł. Połącz się z siecią i odśwież stronę. Jeśli to nie pomoże, sprawdź aktualizację w GitHub Actions." :
        "Nie ma wystarczających danych na tę godzinę. Zmień termin lub czas dojazdu.";
    } else if (time - Date.parse(data.version)/1000 > 3*86400) {
      $("warning").textContent = "Rozkład z "+dayLabel(Date.parse(data.version)/1000,true)+" może nie obejmować ostatnich zmian.";
    } else $("warning").hidden = true;
    const lines = new Set(["91"]);
    for (const t of predictions) {
      if (result && t.end > earliest && t.start < result.end) lines.add(t.line);
    }
    $("range").textContent = [...lines].map(k => lineLabels[k]).join(", ") + " · Tylko pociągi pasażerskie" +
      (date(earliest) !== date(time) ? " · " + dayLabel(earliest) : "");
    document.querySelectorAll(".crossings .tag").forEach((tag,index) => {
      const active = Boolean(result) && lines.has(["91","100","bocznica"][index]);
      tag.classList.toggle("active",active);
      tag.textContent = active ? "Prognoza" : "Brak danych";
    });
    chart(result);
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
      const updatedTrips = unpack(updated);
      if (updatedTrips.length === 0) return;
      data = updated;
      trips = updatedTrips;
      ids = new Set(trips.map(t => t.id));
      predictedFrom = undefined;
      render();
    } catch { /* Continue using the last complete schedule. */ }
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
    try { localStorage.setItem(key, String(travel)); } catch {}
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
  function tick() {
    if (document.hidden && lastMinute) return;
    const time = now();
    $("time").textContent = clock(time);
    if (minute(time)!==lastMinute || fresh(live?.stamp,time)!==lastFresh) render();
    if (time-lastAttempt >= 90 || time<lastAttempt) refresh();
  }
  window.addEventListener("online",() => refresh());
  window.addEventListener("offline",() => { showFeedback(""); render(); });
  document.addEventListener("visibilitychange",tick);
  tick();
  setInterval(tick,1000);
})();

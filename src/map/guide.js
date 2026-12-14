// Read the guide and the map from the same reviewed Groma release.
(() => {
  const byId = (id) => document.getElementById(id);
  const { parts, flows } = JSON.parse(byId("guide-data").textContent);
  const items = new Map(parts.map((p) => [p.id, p]));
  const frame = byId("atlas"),
    stage = frame.parentElement;
  const panel = byId("detail"),
    directory = byId("directory");
  const home = "/map";
  const partLink = (id) => home + "?part=" + encodeURIComponent(id);
  const walkLink = (id, number) => home + "?flow=" + encodeURIComponent(id) + "&step=" + number;
  const childParts = (id) =>
    parts.filter((p) => (p.group || p.parent) === id || (p.kind === "group" && id === "game-browser"));
  let state,
    ready = false,
    view = "iso",
    theme = "dusk",
    markers = [],
    observer,
    paintPending = false;
  let selectingInside = false;
  const element = (tag, cls, label) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (label) node.textContent = label;
    return node;
  };
  const link = (to, cls, label) => {
    const node = element("a", cls, label);
    node.href = to;
    return node;
  };
  const named = (part, cls) => {
    const a = link(partLink(part.id), cls, part.title);
    a.style.setProperty("--tone", "var(--" + (part.color || "blue") + ")");
    return a;
  };
  const all = () => link(home, "all", "← All walkthroughs");
  function entry(location) {
    const params = new URL(location).searchParams;
    const flow = flows.find((f) => f.id === params.get("flow"));
    const part = items.get(params.get("part"));
    const through = Number(params.get("step"));
    const n = flow && Number.isInteger(through) && through >= 1 && through <= flow.steps.length ? through : 1;
    return { flow, n, part, step: flow?.steps[n - 1], index: params.get("tab") === "index" };
  }
  function displayStep({ flow, step, n }) {
    const length = flow.steps.length;
    const title = element("h2", "", flow.title);
    const count = element("div", "step-count", "Step " + n + " of " + length);
    const track = element("div", "track");
    for (let i = 1; i <= length; i++) {
      const segment = link(walkLink(flow.id, i), "", "");
      segment.setAttribute("aria-label", "Step " + i);
      segment.append(element("span"));
      if (i === n) segment.setAttribute("aria-current", "step");
      if (i < n) segment.dataset.done = "";
      track.append(segment);
    }
    const route = element("div", "journey");
    route.append(
      named(items.get(step.source), "chip"),
      element("b", "", "↓"),
      named(items.get(step.target), "chip"),
    );
    const text = element("p", "action", step.action);
    text.setAttribute("role", "status");
    const pager = element("div", "pager");
    pager.append(
      n > 1 ? link(walkLink(flow.id, n - 1), "", "← Previous") : element("span", "", "← Previous"),
      n < length ? link(walkLink(flow.id, n + 1), "gold", "Next →") : link(home, "gold", "Finish ✓"),
    );
    panel.append(all(), title, element("p", "summary", flow.overview), count, track, route, text, pager);
  }
  function displayPart({ part, flow, n }) {
    const back = flow
      ? link(walkLink(flow.id, n), "all", "← " + flow.title)
      : link(home + "?tab=index", "all", "← Map index");
    const parent = items.get(part.group || part.parent);
    const crumb = parent
      ? link(partLink(parent.id), "crumb", parent.title)
      : element(
          "div",
          "crumb",
          part.kind === "actor" ? "Player role" : part.external ? "External service" : "Architecture",
        );
    crumb.style.setProperty("--tone", "var(--" + (part.color || "blue") + ")");
    panel.append(back, element("div"), crumb, element("h2", "", part.title));
    for (const text of part.overview.split("\n\n")) panel.append(element("p", "", text));
    if (part.technology) panel.append(element("p", "technology", part.technology));
    const children = childParts(part.id);
    if (children.length)
      panel.append(element("h3", "", "Explore inside"), ...children.map((p) => named(p, "index-item")));
    const related = flows.filter((f) => f.steps.some((s) => [s.source, s.target].includes(part.id)));
    if (related.length) {
      panel.append(element("h3", "", "Follow a play"));
      for (const f of related) {
        const i = f.steps.findIndex((s) => [s.source, s.target].includes(part.id));
        panel.append(link(walkLink(f.id, i + 1), "index-item", f.title));
      }
    }
    panel.append(all());
  }
  function buildIndex() {
    const section = (name, entries) => {
      const row = element("details");
      row.append(element("summary", "", name), ...entries.map((p) => named(p, "index-item")));
      if (!directory.children.length) row.open = true;
      directory.append(row);
    };
    section(
      "The game",
      parts.filter((p) => ["actor", "container", "system"].includes(p.kind)),
    );
    for (const group of parts.filter((p) => p.kind === "group"))
      section(group.title, [group, ...childParts(group.id)]);
    for (const id of ["game-site", "room-service"]) section(items.get(id).title, childParts(id));
  }
  function search() {
    const params = new URLSearchParams({ theme, view, hud: "off", hide: "" });
    const { part, flow, n } = state;
    if (part) params.set(part.kind, part.id);
    else if (flow) {
      params.set("flow", flow.id);
      params.set("step", String(n));
    } else params.set("system", "block-horde");
    return "?" + params;
  }
  // The Groma viewer accepts ordinary deep links through its iframe bridge.
  function focusMap() {
    if (!ready) return;
    // An older reply can still be queued when the guide changes quickly.
    // Only user interaction inside the map may open a new detail panel.
    selectingInside = false;
    frame.contentWindow.postMessage({ gromaView: search() }, location.origin);
    schedulePins();
  }
  function makePins() {
    const { part, step } = state;
    const ids = part
      ? [part.id]
      : step
        ? [step.source, step.target]
        : ["game-site", "game-browser", "room-service", "cloudflare-realtime", "player", "host"];
    markers = ids.map((id) => {
      const part = items.get(id),
        pin = named(part, "pin");
      pin.hidden = true;
      return {
        id,
        pin,
        selector: part.kind === "group" ? "[data-group='" + id + "']" : "[data-id='" + id + "']",
      };
    });
    byId("markers").replaceChildren(...markers.map((m) => m.pin));
    schedulePins();
  }
  // Labels stay level and readable on a phone. Project them from the real
  // Groma drawing so they follow a drag, a zoom or a change of perspective.
  function schedulePins() {
    if (paintPending || !ready) return;
    paintPending = true;
    requestAnimationFrame(() => {
      paintPending = false;
      const map = frame.contentDocument?.getElementById("map");
      if (!map) return;
      const width = frame.clientWidth,
        height = frame.clientHeight;
      const occupied = [],
        compact = width < 580;
      const shown = [];
      for (const { pin, id, selector } of markers) {
        const box = map.querySelector(selector)?.getBoundingClientRect();
        const active = state.part || state.step;
        if (
          !box ||
          !box.width ||
          (state.part && box.width > 175) ||
          (!active && compact && ["host", "player", "cloudflare-realtime"].includes(id))
        ) {
          pin.hidden = true;
          continue;
        }
        pin.hidden = false;
        const x = box.x + box.width / 2,
          y = box.y + box.height / 2;
        const w = pin.offsetWidth,
          h = pin.offsetHeight;
        let found;
        if (x >= 0 && x <= width && y >= 0 && y <= height) {
          const left = Math.round(Math.max(6, Math.min(x - w / 2, width - w - 6)));
          const gap = Math.min(52, box.height * 0.44) + 12;
          const below = y > height * 0.55 || id === "game-site";
          const choices = [below, !below];
          for (const bottom of choices) {
            const top = Math.round(bottom ? y + gap : Math.max(compact ? 57 : 67, y - h - gap));
            if (top < (compact ? 56 : 66) || top + h > height - 34 || (!bottom && top + h > y - 7)) continue;
            if (
              occupied.some(
                (r) =>
                  left < r.right + 6 && left + w > r.left - 6 && top < r.bottom + 7 && top + h > r.top - 7,
              )
            )
              continue;
            found = {
              left,
              top,
              right: left + w,
              bottom: top + h,
              side: bottom ? "bottom" : "top",
              x: x - left,
            };
            occupied.push(found);
            break;
          }
        }
        shown.push([pin, found]);
      }
      for (const [pin, rect] of shown) {
        pin.hidden = !rect;
        if (rect) {
          pin.dataset.side = rect.side;
          pin.style.transform = "translate(" + rect.left + "px," + rect.top + "px)";
          pin.style.setProperty("--stem", Math.round(rect.x) + "px");
          pin.classList.add("visible");
        }
      }
    });
  }
  function paint() {
    state = entry(location.href);
    const { part, flow, index } = state;
    const heading = part?.title || flow?.title;
    document.title = (heading ? heading + " · " : "") + "Architecture map — Block & Horde";
    byId("intro").hidden = byId("choices").hidden = !!heading;
    byId("stories").setAttribute("aria-pressed", String(!index));
    byId("parts").setAttribute("aria-pressed", String(index));
    directory.hidden = !index;
    byId("list").hidden = index;
    panel.hidden = !heading;
    panel.replaceChildren();
    if (part) displayPart(state);
    else if (flow) displayStep(state);
    document.querySelector(".hint").textContent = heading
      ? "Drag to move · Select a building"
      : "Select a label to explore";
    byId("guide").scrollTop = 0;
    makePins();
    focusMap();
  }
  function go(to, replace = false, focus = false) {
    const target = new URL(to, location.origin);
    if (target.href !== location.href) history[replace ? "replaceState" : "pushState"](null, "", target);
    paint();
    if (focus) {
      const label = panel.querySelector(".action,h2") || byId("intro").querySelector("h2");
      label.tabIndex = -1;
      label.focus({ preventScroll: true });
    }
    window.scrollTo(0, 0);
  }
  function choosePart(id) {
    if (!items.has(id)) return;
    const via = state.flow ? "&flow=" + state.flow.id + "&step=" + state.n : "";
    go(partLink(id) + via);
  }
  // The labels and controls live above the iframe. Send their wheel events
  // to the same Groma handler, with the pointer relative to the drawing.
  function mapPoint(x, y) {
    const rect = frame.getBoundingClientRect();
    return { x: x - rect.left, y: y - rect.top };
  }
  stage.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      if (!ready) return;
      const { x, y } = mapPoint(event.clientX, event.clientY);
      const { deltaMode, deltaX, deltaY, ctrlKey, metaKey, shiftKey, altKey } = event;
      frame.contentDocument.getElementById("map").dispatchEvent(
        new frame.contentWindow.WheelEvent("wheel", {
          bubbles: true,
          cancelable: true,
          clientX: x,
          clientY: y,
          deltaMode,
          deltaX,
          deltaY,
          ctrlKey,
          metaKey,
          shiftKey,
          altKey,
        }),
      );
    },
    { passive: false },
  );
  let gestureScale = 1;
  // Keep both fingers in the document that received the first touch.
  // Groma already handles pinches that start inside its own document.
  function bindPinch(target) {
    const overlay = target === stage;
    let pinch;
    function touch(event) {
      const { touches } = event;
      if (!touches.length) delete stage.dataset.touch;
      else if (event.type === "touchstart") stage.dataset.touch = overlay ? "overlay" : "map";
      if (!overlay) return;
      if (!ready || touches.length !== 2) {
        pinch = null;
        return;
      }
      event.preventDefault();
      const [a, b] = touches;
      const center = mapPoint((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
      const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      if (pinch?.distance && distance) {
        const { camera } = frame.contentWindow;
        camera.panBy(center.x - pinch.center.x, center.y - pinch.center.y);
        camera.zoomAt(distance / pinch.distance, center);
      }
      pinch = { center, distance };
    }
    for (const type of ["touchstart", "touchend", "touchcancel"])
      target.addEventListener(type, touch, { passive: !overlay });
    if (overlay) target.addEventListener("touchmove", touch, { passive: false });

    // Safari trackpads report a cumulative scale. Share it across the frame
    // boundary and ignore duplicate gestures from touchscreen pinches.
    function gesture(event) {
      event.preventDefault();
      if (event.type !== "gesturechange") {
        gestureScale = 1;
        return;
      }
      const { clientX: x, clientY: y, scale } = event;
      if (!ready || stage.dataset.touch || !(scale > 0) || !Number.isFinite(x + y)) return;
      frame.contentWindow.camera.zoomAt(scale / gestureScale, overlay ? mapPoint(x, y) : { x, y });
      gestureScale = scale;
    }
    for (const type of ["gesturestart", "gesturechange", "gestureend"])
      target.addEventListener(type, gesture, { passive: false });
  }
  bindPinch(stage);
  function openViewer() {
    ready = selectingInside = false;
    gestureScale = 1;
    observer?.disconnect();
    delete stage.dataset.touch;
    delete frame.dataset.selection;
    stage.classList.remove("ready");
    frame.contentWindow.location.replace("/atlas/" + search());
  }
  window.addEventListener("message", (e) => {
    if (e.origin !== location.origin || e.source !== frame.contentWindow) return;
    if (typeof e.data?.gromaSelection === "string") {
      // A click inside Groma has selected a building or a group. Follow
      // its actual selection, including keyboard navigation, in the guide.
      frame.dataset.selection = e.data.gromaSelection;
      const params = new URLSearchParams(e.data.gromaSelection);
      for (const [kind, id] of params) {
        if (items.get(id)?.kind !== kind) continue;
        if (id === state.part?.id || id === "block-horde") return;
        if (ready && selectingInside) choosePart(id);
        return;
      }
      return;
    }
    if (!e.data?.gromaReady) return;
    const doc = frame.contentDocument,
      map = doc?.getElementById("map");
    if (!map) return;
    ready = true;
    stage.classList.add("ready");
    bindPinch(doc);
    for (const type of ["pointerdown", "keydown"])
      doc.addEventListener(
        type,
        () => {
          selectingInside = true;
        },
        true,
      );
    observer = new MutationObserver((changes) => {
      if (changes.some((c) => c.type === "childList" || c.target.classList?.contains("camera")))
        schedulePins();
    });
    observer.observe(map, { subtree: true, childList: true, attributes: true, attributeFilter: ["style"] });
    if (frame.contentWindow.location.search !== search()) focusMap();
    schedulePins();
  });
  document.addEventListener("click", (event) => {
    const a = event.target.closest("a");
    if (
      !a ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      a.origin !== location.origin ||
      a.pathname !== home
    )
      return;
    event.preventDefault();
    const next = entry(a.href);
    if (next.part && state.flow) {
      choosePart(next.part.id);
      return;
    }
    const step = !!(state.flow && !state.part && next.flow === state.flow && !next.part);
    go(a.href, step, event.detail === 0);
  });
  byId("stories").onclick = () => go(home, true);
  byId("parts").onclick = () => go(home + "?tab=index", true);
  byId("theme").onclick = (e) => {
    theme = theme === "dusk" ? "paper" : "dusk";
    document.documentElement.dataset.theme = theme;
    const title = theme === "dusk" ? "Use light colors" : "Use dark colors";
    e.currentTarget.title = title;
    e.currentTarget.setAttribute("aria-label", title);
    openViewer();
  };
  for (const btn of document.querySelectorAll("[data-view]"))
    btn.onclick = () => {
      view = btn.dataset.view;
      for (const b of document.querySelectorAll("[data-view]"))
        b.setAttribute("aria-pressed", String(b === btn));
      focusMap();
    };
  for (const btn of document.querySelectorAll("[data-camera]"))
    btn.onclick = () => {
      if (!ready) return;
      if (btn.dataset.camera === "fit") focusMap();
      else frame.contentDocument.getElementById(btn.dataset.camera)?.click();
    };
  window.addEventListener("resize", schedulePins);
  window.addEventListener("popstate", paint);
  buildIndex();
  paint();
  openViewer();
  setTimeout(() => {
    if (ready) return;
    const help = link("/architecture", "", "Read the article →");
    byId("atlas").parentElement.querySelector(".loading").replaceChildren("Map still loading", help);
  }, 12000);
})();

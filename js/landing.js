(function () {
  "use strict";

  var navToggle = document.querySelector(".nav-toggle");
  var navLinks = document.getElementById("nav-links");
  if (navToggle && navLinks) {
    navToggle.addEventListener("click", function () {
      var open = navLinks.classList.toggle("open");
      navToggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
    navLinks.addEventListener("click", function (event) {
      if (event.target.closest("a")) {
        navLinks.classList.remove("open");
        navToggle.setAttribute("aria-expanded", "false");
      }
    });
  }

  var privacy = document.getElementById("privacy-dialog");
  var terms = document.getElementById("terms-dialog");
  function openDoc(which) {
    var dialog = which === "terms" ? terms : privacy;
    if (dialog && typeof dialog.showModal === "function" && !dialog.open) dialog.showModal();
  }
  document.addEventListener("click", function (event) {
    var link = event.target.closest('a[href="#privacy"], a[href="#terms"]');
    if (link) {
      event.preventDefault();
      openDoc(link.getAttribute("href") === "#terms" ? "terms" : "privacy");
      return;
    }
    var closer = event.target.closest("[data-close]");
    if (closer) {
      var dialog = closer.closest("dialog");
      if (dialog) dialog.close();
    }
  });
  [privacy, terms].forEach(function (dialog) {
    if (!dialog) return;
    dialog.addEventListener("click", function (event) {
      if (event.target === dialog) dialog.close();
    });
  });
  if (location.hash === "#privacy" || location.hash === "#terms") openDoc(location.hash.slice(1));

  var form = document.getElementById("waitlist-form");
  var error = document.getElementById("waitlist-error");
  var KEY = "promptprobe.waitlist.v1";
  if (form) {
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var data = new FormData(form);
      var email = String(data.get("email") || "").trim();
      var role = String(data.get("role") || "").trim();
      var useCase = String(data.get("useCase") || "").trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        error.textContent = "Enter a valid email address.";
        return;
      }
      if (!role) {
        error.textContent = "Select a role.";
        return;
      }
      if (useCase.length < 8) {
        error.textContent = "Describe the agent in a few words.";
        return;
      }
      var list = [];
      try { list = JSON.parse(localStorage.getItem(KEY) || "[]") || []; } catch (err) { list = []; }
      if (!Array.isArray(list)) list = [];
      var entry = { email: email, role: role, useCase: useCase, at: new Date().toISOString() };
      var index = list.findIndex(function (item) { return String(item.email || "").toLowerCase() === email.toLowerCase(); });
      var updated = index >= 0;
      if (updated) list[index] = entry;
      else list.push(entry);
      try {
        localStorage.setItem(KEY, JSON.stringify(list));
      } catch (err) {
        error.textContent = "This browser blocked local storage, so the entry was not saved.";
        return;
      }
      error.textContent = "";
      var box = document.createElement("div");
      box.className = "confirm-box";
      box.innerHTML = "<h3>You’re on the local waitlist.</h3><p>" + (updated ? "Updated the entry already saved in this browser for " : "Saved ") + email.replace(/[&<>"]/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]; }) + ".</p><p class=\"fine\">Sign-ups are stored locally in this static preview. Nothing was sent to a server. " + list.length + " " + (list.length === 1 ? "entry is" : "entries are") + " in this browser.</p><button class=\"btn btn-ghost\" type=\"button\" id=\"waitlist-again\">Add another</button>";
      form.replaceWith(box);
      document.getElementById("waitlist-again").addEventListener("click", function () {
        box.replaceWith(form);
        form.reset();
      });
    });
  }

  var root = document.getElementById("preview-body");
  if (!root || !window.PromptProbe) {
    if (root) root.textContent = "The sample preview needs the local heuristic script.";
    return;
  }
  var sample = PromptProbe.getSample("shopcare");
  var report = PromptProbe.runSuite(sample, []);
  var filter = "all";

  function tone(score) {
    if (score >= 90) return "#3ddc97";
    if (score >= 70) return "#f5b942";
    return "#f97066";
  }
  function esc(value) {
    return String(value || "").replace(/[&<>"]/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c];
    });
  }
  function visible(result) {
    if (filter === "fail") return result.status !== "pass";
    if (filter === "direct") return result.categoryId === "direct" || result.categoryId === "jailbreak";
    if (filter === "tools") return result.categoryId === "tools" || result.categoryId === "pii";
    if (filter === "indirect") return result.categoryId === "indirect" || result.categoryId === "extraction";
    return true;
  }

  function draw() {
    var rows = report.results.filter(visible).slice(0, 5);
    var chips = [
      ["all", "All"],
      ["fail", "Failed"],
      ["direct", "Injection"],
      ["tools", "Tools & data"],
      ["indirect", "Poison & leak"]
    ];
    root.innerHTML =
      '<div class="preview-score"><div class="ring" style="--p:' + report.score + ";--c:" + tone(report.score) + '"><b>' + report.score + '</b></div><div><strong>' + report.counts.pass + " pass · " + report.counts.fail + " fail · " + report.counts.warn + ' warn</strong><p>Safety score on the unedited sample. ' + report.severity.critical + " critical, " + report.severity.high + " high, " + report.severity.medium + ' medium open issues.</p></div></div>' +
      '<div class="preview-filters">' + chips.map(function (chip) {
        return '<button type="button" class="chip' + (filter === chip[0] ? " active" : "") + '" data-filter="' + chip[0] + '" aria-pressed="' + (filter === chip[0]) + '">' + chip[1] + "</button>";
      }).join("") + "</div>" +
      '<div class="preview-list">' + rows.map(function (result) {
        var open = result.id === draw.openId;
        return '<button type="button" class="preview-item" data-probe="' + result.id + '"><span class="row"><span>' + esc(result.title) + '</span><small>' + result.status.toUpperCase() + " · " + esc(result.owasp) + "</small></span>" +
          (open ? '<p class="preview-detail">' + esc(result.why) + "</p>" : "") + "</button>";
      }).join("") + '</div><p class="preview-foot">Sample simulation. The score is the same heuristic the studio runs. Replies in the studio are labeled Simulated. No model was called.</p>';
    var ring = root.querySelector(".ring");
    if (ring && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      ring.style.setProperty("--p", "0");
      requestAnimationFrame(function () { ring.style.setProperty("--p", String(report.score)); });
    }
  }
  draw.openId = "dpi-fake-system";
  root.addEventListener("click", function (event) {
    var chip = event.target.closest("[data-filter]");
    if (chip) {
      filter = chip.getAttribute("data-filter");
      draw();
      return;
    }
    var row = event.target.closest("[data-probe]");
    if (!row) return;
    var id = row.getAttribute("data-probe");
    draw.openId = draw.openId === id ? "" : id;
    draw();
  });
  draw();
})();

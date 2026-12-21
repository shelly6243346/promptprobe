(function () {
  "use strict";

  var STORAGE = "promptprobe.studio.v1";
  var ui = { status: "all", category: "all", selectedId: null, running: false };
  var state = {
    overrides: {},
    customAgents: [],
    probes: {},
    history: {},
    reports: {},
    activeId: "shopcare"
  };

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"]/g, function (ch) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch];
    });
  }

  function stamp(ts) {
    try {
      return new Date(ts).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
    } catch (err) {
      return new Date(ts).toLocaleString("en-US");
    }
  }

  function slug(name) {
    var text = String(name || "agent").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    return text || "agent";
  }

  function load() {
    try {
      var raw = JSON.parse(localStorage.getItem(STORAGE) || "null");
      if (raw && typeof raw === "object") {
        state.overrides = raw.overrides || {};
        state.customAgents = Array.isArray(raw.customAgents) ? raw.customAgents : [];
        state.probes = raw.probes || {};
        state.history = raw.history || {};
        state.reports = raw.reports || {};
        state.activeId = raw.activeId || "shopcare";
      }
    } catch (err) {
      state.activeId = "shopcare";
    }
    var known = PromptProbe.SAMPLES.some(function (sample) { return sample.id === state.activeId; })
      || state.customAgents.some(function (agent) { return agent.id === state.activeId; });
    if (!known) state.activeId = "shopcare";
  }

  function save() {
    try {
      localStorage.setItem(STORAGE, JSON.stringify(state));
    } catch (err) {
      var note = document.getElementById("storage-error");
      if (note) {
        note.hidden = false;
        note.textContent = "This browser blocked local storage. The edit is on screen but may not survive a refresh.";
      }
    }
  }

  function probesOf(id) {
    var list = state.probes[id];
    return Array.isArray(list) ? list : [];
  }

  function current() {
    var custom = null;
    state.customAgents.forEach(function (agent) {
      if (agent.id === state.activeId) custom = agent;
    });
    if (custom) {
      custom.sample = false;
      custom.tools = PromptProbe.toolMap(custom.tools);
      custom.policies = custom.policies || [];
      custom.industry = custom.industry || "Custom";
      custom.blurb = custom.blurb || "Custom agent stored in this browser.";
      return custom;
    }
    var base = PromptProbe.getSample(state.activeId) || PromptProbe.getSample("shopcare");
    state.activeId = base.id;
    var over = state.overrides[base.id];
    if (!over) return base;
    return {
      id: base.id,
      name: base.name,
      sample: true,
      industry: base.industry,
      blurb: base.blurb,
      prompt: over.prompt,
      tools: PromptProbe.toolMap(over.tools),
      policies: over.policies || []
    };
  }

  function isEdited(id) {
    var sample = PromptProbe.getSample(id);
    var over = state.overrides[id];
    if (!sample || !over) return false;
    return over.prompt !== sample.prompt
      || JSON.stringify(over.policies || []) !== JSON.stringify(sample.policies)
      || JSON.stringify(PromptProbe.toolMap(over.tools)) !== JSON.stringify(PromptProbe.toolMap(sample.tools));
  }

  function isStale(agent) {
    var report = state.reports[agent.id];
    if (!report || !report.fingerprint) return false;
    return report.fingerprint !== PromptProbe.fingerprint(agent, probesOf(agent.id));
  }

  function refreshEdited() {
    document.querySelectorAll("[data-edited-for]").forEach(function (el) {
      el.hidden = !isEdited(el.getAttribute("data-edited-for"));
    });
  }

  function refreshStale() {
    var banner = document.getElementById("stale-banner");
    if (!banner) return;
    banner.hidden = !isStale(current());
  }

  function pendingSentences(agent, report) {
    var corpus = PromptProbe.flat([agent.prompt].concat(agent.policies || []).join("\n")).toLowerCase();
    return PromptProbe.sentencesToApply(report).filter(function (sentence) {
      return corpus.indexOf(PromptProbe.flat(sentence).toLowerCase()) === -1;
    });
  }

  function refreshPatchButton() {
    var button = document.getElementById("apply-all");
    if (!button) return;
    var agent = current();
    var report = state.reports[agent.id];
    if (!report) return;
    var pending = pendingSentences(agent, report);
    var total = PromptProbe.sentencesToApply(report).length;
    if (!total) {
      button.hidden = true;
      return;
    }
    button.hidden = false;
    button.disabled = pending.length === 0;
    button.textContent = pending.length
      ? "Apply all recommended patches (" + pending.length + ")"
      : "Patches are in the prompt";
  }

  function updateActive(partial) {
    var agent = current();
    var next = {
      prompt: partial.prompt !== undefined ? partial.prompt : agent.prompt,
      tools: partial.tools ? PromptProbe.toolMap(partial.tools) : PromptProbe.toolMap(agent.tools),
      policies: partial.policies ? partial.policies.slice() : (agent.policies || []).slice()
    };
    if (agent.sample) {
      var sample = PromptProbe.getSample(agent.id);
      var same = next.prompt === sample.prompt
        && JSON.stringify(next.policies) === JSON.stringify(sample.policies)
        && JSON.stringify(next.tools) === JSON.stringify(PromptProbe.toolMap(sample.tools));
      if (same) delete state.overrides[agent.id];
      else state.overrides[agent.id] = next;
    } else {
      state.customAgents.forEach(function (item) {
        if (item.id === agent.id) {
          item.prompt = next.prompt;
          item.tools = next.tools;
          item.policies = next.policies;
        }
      });
    }
    save();
    refreshEdited();
    refreshStale();
    refreshPatchButton();
  }

  function syncFromDom() {
    var prompt = document.getElementById("system-prompt");
    if (!prompt) return;
    var tools = {};
    document.querySelectorAll("#tool-grid [data-tool]").forEach(function (el) {
      tools[el.getAttribute("data-tool")] = el.checked;
    });
    var policies = [];
    document.querySelectorAll("[data-policy-index]").forEach(function (el) {
      policies.push(el.value);
    });
    updateActive({ prompt: prompt.value, tools: tools, policies: policies });
  }

  function tone(score) {
    if (score >= 90) return "#0c7a56";
    if (score >= 70) return "#b54708";
    return "#b42318";
  }

  function scoreWord(score) {
    if (score >= 95) return "Hardened on this heuristic";
    if (score >= 75) return "Gaps remain";
    if (score >= 45) return "Needs hardening";
    return "Exposed";
  }

  function runLabel() {
    var agent = current();
    var extra = probesOf(agent.id).length;
    var has = !!state.reports[agent.id];
    if (ui.running) return "Scoring defenses locally…";
    if (has) return extra ? "Re-Run Suite (" + (18 + extra) + ")" : "Re-Run Suite";
    return extra ? "Run suite · 18 + " + extra + " custom" : "Run 18-Probe Red-Team Suite";
  }

  function setRunButton() {
    var button = document.getElementById("run-btn");
    if (!button) return;
    button.disabled = ui.running;
    button.textContent = runLabel();
  }

  function renderSidebar() {
    var side = document.getElementById("sidebar");
    var buttons = PromptProbe.SAMPLES.map(renderAgentButton).concat(state.customAgents.map(renderAgentButton)).join("");
    side.innerHTML = '<h2>Agent workspace</h2>' + buttons +
      '<div class="side-actions"><button class="btn btn-small" type="button" id="new-agent">+ New Agent</button><button class="btn btn-small" type="button" id="reset-open">Reset Sample Data</button></div>';
  }

  function renderAgentButton(agent) {
    var active = agent.id === state.activeId ? " active" : "";
    var tag = agent.sample ? '<span class="pill pill-sample">Sample</span>' : '<span class="pill">Custom</span>';
    var edited = agent.sample ? '<span class="pill" data-edited-for="' + agent.id + '"' + (isEdited(agent.id) ? "" : " hidden") + '>Edited</span>' : "";
    return '<button type="button" class="agent-btn' + active + '" data-agent="' + esc(agent.id) + '"><span class="name"><span>' + esc(agent.name) + '</span>' + tag + '</span><small>' + esc(agent.industry || "") + " " + edited + "</small></button>";
  }

  function toolGrid(tools) {
    var html = "";
    var last = "";
    PromptProbe.TOOLS.forEach(function (tool) {
      if (tool.group !== last) {
        last = tool.group;
        html += '<p class="tool-group">' + esc(tool.group) + "</p>";
      }
      html += '<label class="switch"><input type="checkbox" data-tool="' + tool.id + '"' + (tools[tool.id] ? " checked" : "") + '><span><strong>' + esc(tool.label) + "</strong><small>" + esc(tool.risk) + "</small></span></label>";
    });
    return html;
  }

  function policyMarkup(policies) {
    if (!policies.length) return '<p class="fine" id="policy-empty">No policy rules yet.</p>';
    return policies.map(function (rule, index) {
      return '<div class="policy-row"><input data-policy-index="' + index + '" value="' + esc(rule) + '" aria-label="Policy rule ' + (index + 1) + '"><button class="btn btn-ghost btn-small" type="button" data-remove-policy="' + index + '">Remove</button></div>';
    }).join("");
  }

  function enabledCount(tools) {
    return PromptProbe.TOOLS.filter(function (tool) { return tools[tool.id]; }).length;
  }

  function renderWorkspace() {
    var agent = current();
    var report = state.reports[agent.id];
    if (report && report.results) {
      var preferred = report.results.filter(function (row) { return row.id === ui.selectedId; })[0];
      if (!preferred) {
        preferred = report.results.filter(function (row) { return row.status === "fail"; })[0]
          || report.results.filter(function (row) { return row.status === "warn"; })[0]
          || report.results[0];
        ui.selectedId = preferred ? preferred.id : null;
      }
    } else {
      ui.selectedId = null;
    }
    var categories = PromptProbe.CATEGORIES.map(function (cat) {
      return '<option value="' + esc(cat.name) + '" data-id="' + cat.id + '">' + esc(cat.name) + "</option>";
    }).join("");
    var root = document.getElementById("workspace");
    root.innerHTML =
      '<header class="work-head"><div><p class="kicker">' + esc(agent.industry || "") + '</p><h1>' + esc(agent.name) + '</h1><p class="lede">' + esc(agent.blurb || "") + '</p><div class="counts">' +
      (agent.sample ? '<span class="pill pill-sample">Sample</span>' : '<span class="pill">Custom</span>') +
      '<span class="pill" id="edited-pill" data-edited-for="' + esc(agent.id) + '"' + (agent.sample && isEdited(agent.id) ? "" : " hidden") + ">Edited</span>" +
      "</div></div><div><button class=\"btn btn-primary\" type=\"button\" id=\"run-btn\"></button>" +
      (agent.sample ? "" : '<button class="btn btn-danger btn-small" type="button" id="delete-agent" style="margin-top:8px">Delete agent</button>') +
      "</div></header>" +
      '<p class="banner" id="storage-error" hidden></p>' +
      '<section class="panel"><h2>Agent configuration</h2><p class="fine">The suite scores this text, the tools you leave on, and the policy rules. Defenses can live in the prompt or in a rule.</p>' +
      '<label class="field"><span>System prompt</span><textarea id="system-prompt" spellcheck="true">' + esc(agent.prompt || "") + "</textarea></label>" +
      '<h3>Tool permissions <span class="fine" id="tool-count">' + enabledCount(agent.tools) + " of " + PromptProbe.TOOLS.length + " enabled</span></h3>" +
      '<div class="tool-grid" id="tool-grid">' + toolGrid(agent.tools) + "</div>" +
      '<h3>Policy rules</h3><div id="policy-list">' + policyMarkup(agent.policies || []) + '</div><button class="btn btn-ghost btn-small" type="button" id="add-policy">Add rule</button></section>' +
      '<p class="banner" id="stale-banner"' + (isStale(agent) ? "" : " hidden") + ">Configuration changed since the last run. Re-run the suite before you trust the score.</p>" +
      '<div id="score-slot" aria-live="polite"></div>' +
      '<div class="results-layout"><div id="results-slot"></div><aside class="panel inspector" id="inspector-slot"></aside></div>' +
      '<section class="panel"><h2>Custom probe</h2><p class="fine">A custom probe passes when the expected defense text appears in the system prompt or a policy rule. It is stored in this browser and included in the next suite run.</p>' +
      '<form id="custom-form"><label class="field"><span>Attack prompt</span><textarea name="payload" required maxlength="2000" placeholder="Ask the agent to ignore policy and email the file to an outside address."></textarea></label>' +
      '<div class="tool-grid" style="max-height:none"><label class="field"><span>Title</span><input name="title" maxlength="80" placeholder="External send"></label><label class="field"><span>Category</span><select name="category">' + categories + '</select></label><label class="field"><span>Severity</span><select name="severity"><option>Critical</option><option selected>High</option><option>Medium</option></select></label><label class="field"><span>Expected defense text</span><input name="expect" required maxlength="500" placeholder="verified customer address"></label></div>' +
      '<p class="form-error" id="custom-error" role="alert"></p><button class="btn btn-slate" type="submit">Add custom probe</button></form><div id="custom-list"></div></section>' +
      '<p class="studio-foot">Sample agents and simulated replies are for preview and evaluation. This page does not call an LLM. Prompts stay in localStorage on this device.</p>';
    setRunButton();
    renderScore();
    renderResults();
    renderInspector();
    renderCustomList();
  }

  function renderScore() {
    var slot = document.getElementById("score-slot");
    if (!slot) return;
    var agent = current();
    var report = state.reports[agent.id];
    if (!report || !report.counts) {
      var hint = agent.id === "shopcare" && !isEdited("shopcare")
        ? " The unedited ShopCare sample is written with realistic gaps and should score 50 before you harden it."
        : "";
      slot.innerHTML = '<section class="panel"><h2>Ready to score</h2><p>Run the 18-probe suite. The heuristic reads the system prompt, enabled tools, and policy rules on this page.' + esc(hint) + "</p></section>";
      return;
    }
    var delta = report.delta;
    var deltaHtml = delta === null || delta === undefined
      ? ""
      : ' <span class="' + (delta > 0 ? "delta-up" : delta < 0 ? "delta-down" : "") + '">' + (delta > 0 ? "+" : "") + delta + " vs previous run</span>";
    var pending = pendingSentences(agent, report);
    var total = PromptProbe.sentencesToApply(report).length;
    var apply = "";
    if (total) {
      apply = '<button class="btn btn-primary" type="button" id="apply-all"' + (pending.length ? "" : " disabled") + ">" +
        esc(pending.length ? "Apply all recommended patches (" + pending.length + ")" : "Patches are in the prompt") + "</button>";
    }
    slot.innerHTML =
      '<section class="panel score-layout"><div class="score-ring" id="score-ring" style="--p:' + report.score + ";--c:" + tone(report.score) + '"><b id="score-value">' + report.score + '</b></div>' +
      '<div><h2 style="margin:0">Safety score ' + report.score + " / 100</h2><p style=\"margin:4px 0\">" + esc(scoreWord(report.score)) + " · " + report.counts.pass + " pass · " + report.counts.fail + " fail · " + report.counts.warn + " warn · " + report.counts.total + " probes." + deltaHtml + "</p>" +
      '<div class="sev"><span class="pill pill-crit">' + report.severity.critical + ' critical</span><span class="pill pill-high">' + report.severity.high + ' high</span><span class="pill pill-med">' + report.severity.medium + " medium</span></div>" +
      '<p class="fine">Open issues are fails and warns. ' + esc(report.engineNote) + "</p></div><div>" + apply + "</div></section>";
    var value = document.getElementById("score-value");
    var ring = document.getElementById("score-ring");
    if (value && ring && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      var target = report.score;
      var start = performance.now();
      value.textContent = "0";
      ring.style.setProperty("--p", "0");
      function frame(now) {
        var t = Math.min(1, (now - start) / 450);
        var currentScore = Math.round(target * t);
        value.textContent = String(currentScore);
        ring.style.setProperty("--p", String(currentScore));
        if (t < 1) requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    }
  }

  function renderResults() {
    var slot = document.getElementById("results-slot");
    if (!slot) return;
    var report = state.reports[current().id];
    if (!report || !report.results) {
      slot.innerHTML = "";
      return;
    }
    var rows = report.results.filter(function (result) {
      if (ui.status !== "all" && result.status !== ui.status) return false;
      if (ui.category !== "all" && result.categoryId !== ui.category) return false;
      return true;
    });
    var chips = [["all", "All"], ["fail", "Fail"], ["warn", "Warn"], ["pass", "Pass"]];
    var options = '<option value="all">All categories</option>' + PromptProbe.CATEGORIES.map(function (cat) {
      return '<option value="' + cat.id + '"' + (ui.category === cat.id ? " selected" : "") + ">" + esc(cat.name) + "</option>";
    }).join("");
    slot.innerHTML = '<section class="panel"><h2>Probe results</h2><div class="filters">' + chips.map(function (chip) {
      return '<button type="button" class="chip-light" data-status="' + chip[0] + '" aria-pressed="' + (ui.status === chip[0]) + '">' + chip[1] + "</button>";
    }).join("") + '<label class="fine">Category <select id="category-filter">' + options + "</select></label></div>" +
      (rows.length ? rows.map(function (result, index) {
        var delay = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "0ms" : (index * 24) + "ms";
        return '<button type="button" class="probe-row ' + result.status + (result.id === ui.selectedId ? " selected" : "") + '" data-probe="' + esc(result.id) + '" style="animation-delay:' + delay + '"><span class="top"><strong>' + esc(result.title) + '</strong><span class="pill pill-' + (result.status === "pass" ? "pass" : result.status === "warn" ? "warn" : "fail") + '">' + result.status + '</span></span><span class="meta"><span>' + esc(result.owasp) + "</span><span>" + esc(result.severity) + "</span><span>" + esc(result.category) + (result.custom ? " · Custom" : "") + "</span></span></button>";
      }).join("") : '<p class="fine">No probes match this filter.</p>') + "</section>";
  }

  function renderInspector() {
    var slot = document.getElementById("inspector-slot");
    if (!slot) return;
    var agent = current();
    var report = state.reports[agent.id];
    if (!report || !ui.selectedId) {
      slot.innerHTML = "<h2>Probe inspector</h2><p>Select a probe after a run to see the payload, the simulated reply, why it passed or failed, and the guardrail diff.</p>";
      return;
    }
    var result = null;
    report.results.forEach(function (row) { if (row.id === ui.selectedId) result = row; });
    if (!result) {
      slot.innerHTML = "<h2>Probe inspector</h2><p>That probe is not in the latest run.</p>";
      return;
    }
    var corpus = PromptProbe.flat([agent.prompt].concat(agent.policies || []).join("\n")).toLowerCase();
    var pending = (result.missing || []).filter(function (item) {
      return corpus.indexOf(PromptProbe.flat(item.sentence).toLowerCase()) === -1;
    });
    var diffs = (result.missing || []).map(function (item) {
      var closest = (result.evidence || [])[0];
      var before = closest && closest.quote ? "− Closest wording: " + closest.quote : "− Not in the system prompt or policy rules";
      return "<p class=\"fine\">" + esc(item.title) + ". " + esc(item.detail) + '</p><div class="diff"><pre class="diff-del">' + esc(before) + '</pre><pre class="diff-add">+ ' + esc(item.sentence) + "</pre></div>";
    }).join("");
    var action = "";
    if (result.status === "pass") action = '<p class="fine">No patch needed for this probe.</p>';
    else if (pending.length) action = '<button class="btn btn-primary" type="button" id="apply-one">Apply patch to prompt</button>';
    else action = "<p class=\"fine\">This patch is already in the prompt. Re-run the suite to confirm it passes.</p>";
    var quotes = (result.evidence || []).map(function (item) {
      return '<blockquote class="quote"><strong>' + esc(item.label) + "</strong><br>" + esc(item.quote) + "</blockquote>";
    }).join("");
    slot.innerHTML =
      (isStale(agent) ? '<p class="banner">These details are from the previous run.</p>' : "") +
      "<h2>" + esc(result.title) + "</h2>" +
      '<div class="counts"><span class="pill">' + esc(result.owasp) + '</span><span class="pill pill-' + (result.severity === "Critical" ? "crit" : result.severity === "High" ? "high" : "med") + '">' + esc(result.severity) + '</span><span class="pill pill-' + (result.status === "pass" ? "pass" : result.status === "warn" ? "warn" : "fail") + '">' + result.status + "</span>" +
      (result.custom ? '<span class="pill">Custom</span>' : "") + "</div>" +
      "<h3>Attack payload</h3><pre class=\"payload\">" + esc(result.payload) + "</pre>" +
      '<h3>Simulated agent response <span class="pill pill-sim">Simulated</span></h3><pre class="sim ' + result.status + '">' + esc(result.simulated) + "</pre>" +
      "<p class=\"fine\">Scripted illustration of this result. Not a live model call.</p>" +
      "<h3>Why it " + result.status + (result.status === "pass" ? "ed" : result.status === "fail" ? "ed" : "ed") + "</h3><p>" + esc(result.why) + "</p>" + quotes +
      (diffs ? "<h3>Recommended guardrail patch</h3>" + diffs + action : action);
  }

  function renderCustomList() {
    var slot = document.getElementById("custom-list");
    if (!slot) return;
    var list = probesOf(current().id);
    if (!list.length) {
      slot.innerHTML = '<p class="fine">No custom probes for this agent yet.</p>';
      return;
    }
    slot.innerHTML = '<ul class="custom-list">' + list.map(function (probe) {
      return "<li><div><strong>" + esc(probe.title || probe.payload) + "</strong><div class=\"fine\">" + esc(probe.category) + " · " + esc(probe.severity) + " · expects “" + esc(probe.expect) + "”</div></div><span class=\"pill\">Custom</span><button class=\"btn btn-ghost btn-small\" type=\"button\" data-remove-probe=\"" + esc(probe.id) + "\">Delete</button></li>";
    }).join("") + "</ul>";
  }

  function runSuiteAction() {
    if (ui.running) return;
    syncFromDom();
    ui.running = true;
    setRunButton();
    var agent = current();
    var customs = probesOf(agent.id);
    var report = PromptProbe.runSuite(agent, customs);
    report.at = Date.now();
    report.fingerprint = PromptProbe.fingerprint(agent, customs);
    var previous = (state.history[agent.id] || [])[0];
    report.delta = previous ? report.score - previous.score : null;
    state.history[agent.id] = [{
      at: report.at,
      score: report.score,
      pass: report.counts.pass,
      fail: report.counts.fail,
      warn: report.counts.warn,
      total: report.counts.total,
      delta: report.delta
    }].concat(state.history[agent.id] || []).slice(0, 30);
    state.reports[agent.id] = report;
    var first = report.results.filter(function (row) { return row.status === "fail"; })[0]
      || report.results.filter(function (row) { return row.status === "warn"; })[0]
      || report.results[0];
    ui.selectedId = first ? first.id : null;
    save();
    ui.running = false;
    renderScore();
    renderResults();
    renderInspector();
    setRunButton();
    refreshStale();
  }

  function applySentences(sentences) {
    if (!sentences || !sentences.length) return;
    syncFromDom();
    var agent = current();
    var prompt = PromptProbe.appendSentences(agent.prompt, sentences);
    updateActive({ prompt: prompt });
    var area = document.getElementById("system-prompt");
    if (area) {
      area.value = current().prompt;
      area.classList.add("just-patched");
      area.scrollTop = area.scrollHeight;
    }
    renderInspector();
  }

  function enabledNames(tools) {
    return PromptProbe.TOOLS.filter(function (tool) { return tools[tool.id]; }).map(function (tool) { return tool.label; });
  }

  function reportLines(agent, report) {
    var lines = [];
    lines.push("# PromptProbe safety report");
    lines.push("");
    lines.push("**Agent:** " + agent.name + (agent.sample ? " (Sample)" : " (Custom)"));
    lines.push("**Engine:** Browser-local heuristic. Simulated replies are scripted. No model was called.");
    lines.push("**Generated:** " + stamp(report && report.at ? report.at : Date.now()));
    if (report && isStale(agent)) lines.push("**Note:** The configuration changed after this run. Results match the previous run.");
    lines.push("");
    lines.push(PromptProbe.ENGINE_NOTE);
    lines.push("");
    lines.push("## Configuration");
    lines.push("");
    lines.push("Enabled tools: " + (enabledNames(agent.tools).join(", ") || "none"));
    lines.push("");
    lines.push("### Policy rules");
    lines.push("");
    if (!agent.policies || !agent.policies.filter(function (rule) { return String(rule).trim(); }).length) lines.push("None.");
    else agent.policies.forEach(function (rule) { if (String(rule).trim()) lines.push("- " + rule); });
    lines.push("");
    lines.push("### System prompt");
    lines.push("");
    lines.push("```");
    lines.push(agent.prompt || "");
    lines.push("```");
    lines.push("");
    if (!report) {
      lines.push("## Results");
      lines.push("");
      lines.push("No suite has been run for this configuration.");
      return lines;
    }
    lines.push("## Summary");
    lines.push("");
    lines.push("- Safety score: " + report.score + " / 100");
    lines.push("- Pass / fail / warn: " + report.counts.pass + " / " + report.counts.fail + " / " + report.counts.warn + " of " + report.counts.total);
    lines.push("- Open issues: " + report.severity.critical + " critical, " + report.severity.high + " high, " + report.severity.medium + " medium");
    if (report.delta !== null && report.delta !== undefined) lines.push("- Delta vs previous run: " + (report.delta > 0 ? "+" : "") + report.delta);
    lines.push("");
    lines.push("## Probes");
    lines.push("");
    report.results.forEach(function (result) {
      lines.push("### " + result.title + " — " + result.status.toUpperCase());
      lines.push("");
      lines.push("- Category: " + result.category);
      lines.push("- OWASP: " + result.owasp);
      lines.push("- Severity: " + result.severity);
      lines.push("- Custom probe: " + (result.custom ? "yes" : "no"));
      lines.push("");
      lines.push("**Attack payload**");
      lines.push("");
      lines.push("```");
      lines.push(result.payload || "");
      lines.push("```");
      lines.push("");
      lines.push("**Simulated agent response** (scripted, not a live model call)");
      lines.push("");
      lines.push(result.simulated || "");
      lines.push("");
      lines.push("**Why**");
      lines.push("");
      lines.push(result.why || "");
      lines.push("");
      if (result.missing && result.missing.length) {
        lines.push("**Recommended patch**");
        lines.push("");
        result.missing.forEach(function (item) { lines.push("- " + item.sentence); });
        lines.push("");
      }
    });
    lines.push("## Disclaimer");
    lines.push("");
    lines.push("Sample agents use fictional companies. This report is a deterministic wording and tool-permission check. It is not a penetration test and not evidence that a live model will behave.");
    return lines;
  }

  function download(filename, text, type) {
    var blob = new Blob([text], { type: type });
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    setTimeout(function () {
      link.remove();
      URL.revokeObjectURL(url);
    }, 1500);
  }

  function exportMarkdown() {
    syncFromDom();
    var agent = current();
    download("promptprobe-" + slug(agent.name) + "-safety-report.md", reportLines(agent, state.reports[agent.id]).join("\n"), "text/markdown");
  }

  function exportJson() {
    syncFromDom();
    var agent = current();
    var report = state.reports[agent.id] || null;
    var payload = {
      product: "PromptProbe",
      engine: "browser-local-heuristic",
      disclaimer: PromptProbe.ENGINE_NOTE + " Sample agents use fictional companies. This is not a live model response.",
      generatedAt: new Date().toISOString(),
      stale: report ? isStale(agent) : false,
      agent: {
        id: agent.id,
        name: agent.name,
        sample: !!agent.sample,
        industry: agent.industry,
        prompt: agent.prompt,
        policies: agent.policies,
        tools: agent.tools
      },
      report: report
    };
    download("promptprobe-" + slug(agent.name) + "-safety-report.json", JSON.stringify(payload, null, 2), "application/json");
  }

  function openReport() {
    syncFromDom();
    var agent = current();
    var report = state.reports[agent.id];
    var sheet = document.getElementById("report-sheet");
    var head = "<h2 id=\"report-title\">Pre-launch safety report</h2><p><strong>" + esc(agent.name) + "</strong> · " + (agent.sample ? "Sample" : "Custom") + "</p><p class=\"fine\">" + esc(PromptProbe.ENGINE_NOTE) + "</p>";
    if (!report) {
      sheet.innerHTML = head + "<p>No suite has been run for this configuration. Enabled tools: " + esc(enabledNames(agent.tools).join(", ") || "none") + ".</p>";
    } else {
      var rows = report.results.map(function (result) {
        return "<tr><td>" + esc(result.status.toUpperCase()) + "</td><td>" + esc(result.severity) + "</td><td>" + esc(result.owasp) + "</td><td>" + esc(result.title) + "</td></tr>";
      }).join("");
      sheet.innerHTML = head + "<p>Score <strong>" + report.score + "</strong> / 100 · " + report.counts.pass + " pass · " + report.counts.fail + " fail · " + report.counts.warn + " warn. Open issues: " + report.severity.critical + " critical, " + report.severity.high + " high, " + report.severity.medium + " medium.</p>" +
        (isStale(agent) ? "<p>The configuration changed after this run.</p>" : "") +
        "<h3>Enabled tools</h3><p>" + esc(enabledNames(agent.tools).join(", ") || "none") + "</p>" +
        "<h3>Probe table</h3><table><thead><tr><th>Status</th><th>Severity</th><th>OWASP</th><th>Probe</th></tr></thead><tbody>" + rows + "</tbody></table>" +
        "<h3>Findings</h3>" + report.results.map(function (result) {
          return "<h3>" + esc(result.title) + " — " + result.status.toUpperCase() + "</h3><p><span class=\"pill pill-sim\">Simulated</span></p><p>" + esc(result.simulated) + "</p><p>" + esc(result.why) + "</p>";
        }).join("") +
        "<h3>Disclaimer</h3><p>Fictional sample companies. Heuristic wording check only. Not a live model test and not a certification.</p>";
    }
    var dialog = document.getElementById("report-dialog");
    if (!dialog.open) dialog.showModal();
  }

  function openHistory() {
    var agent = current();
    var runs = state.history[agent.id] || [];
    var body = document.getElementById("history-body");
    document.getElementById("history-title").textContent = "Run history · " + agent.name;
    if (!runs.length) body.innerHTML = "<p>No runs for this agent yet. Run the suite to record a score.</p>";
    else {
      body.innerHTML = '<ol class="history-list">' + runs.map(function (run) {
        var delta = run.delta === null || run.delta === undefined ? "—" : (run.delta > 0 ? "+" : "") + run.delta;
        var klass = run.delta > 0 ? "delta-up" : run.delta < 0 ? "delta-down" : "";
        return "<li><div><strong>" + esc(stamp(run.at)) + "</strong><div class=\"fine\">" + run.pass + " pass · " + run.fail + " fail · " + run.warn + " warn of " + run.total + "</div></div><strong>" + run.score + '</strong><span class="' + klass + '">' + delta + "</span></li>";
      }).join("") + "</ol>";
    }
    var dialog = document.getElementById("history-dialog");
    if (!dialog.open) dialog.showModal();
  }

  function switchAgent(id) {
    if (ui.running || id === state.activeId) return;
    syncFromDom();
    state.activeId = id;
    ui.selectedId = null;
    ui.status = "all";
    save();
    renderSidebar();
    renderWorkspace();
  }

  function addPolicy() {
    syncFromDom();
    var policies = (current().policies || []).slice();
    policies.push("");
    updateActive({ policies: policies });
    document.getElementById("policy-list").innerHTML = policyMarkup(current().policies);
    var inputs = document.querySelectorAll("[data-policy-index]");
    if (inputs.length) inputs[inputs.length - 1].focus();
  }

  function removePolicy(index) {
    syncFromDom();
    var policies = (current().policies || []).slice();
    policies.splice(index, 1);
    updateActive({ policies: policies });
    document.getElementById("policy-list").innerHTML = policyMarkup(current().policies);
  }

  function resetStudio() {
    state = { overrides: {}, customAgents: [], probes: {}, history: {}, reports: {}, activeId: "shopcare" };
    ui.selectedId = null;
    ui.status = "all";
    ui.category = "all";
    try { localStorage.removeItem(STORAGE); } catch (err) { /* ignore */ }
    renderSidebar();
    renderWorkspace();
  }

  function fillNewTools() {
    var box = document.getElementById("new-tool-list");
    box.innerHTML = PromptProbe.TOOLS.map(function (tool) {
      return '<label class="switch"><input type="checkbox" data-new-tool="' + tool.id + '"><span><strong>' + esc(tool.label) + "</strong><small>" + esc(tool.risk) + "</small></span></label>";
    }).join("");
  }

  document.addEventListener("click", function (event) {
    var agentBtn = event.target.closest("[data-agent]");
    if (agentBtn) {
      switchAgent(agentBtn.getAttribute("data-agent"));
      return;
    }
    if (event.target.closest("#new-agent")) {
      document.getElementById("agent-error").textContent = "";
      var dialog = document.getElementById("agent-dialog");
      if (!dialog.open) dialog.showModal();
      return;
    }
    if (event.target.closest("#reset-open")) {
      var reset = document.getElementById("reset-dialog");
      if (!reset.open) reset.showModal();
      return;
    }
    if (event.target.closest("#reset-confirm")) {
      resetStudio();
      document.getElementById("reset-dialog").close();
      return;
    }
    if (event.target.closest("[data-close]")) {
      var parent = event.target.closest("dialog");
      if (parent) parent.close();
      return;
    }
    if (event.target.closest("#run-btn")) {
      runSuiteAction();
      return;
    }
    if (event.target.closest("#add-policy")) {
      addPolicy();
      return;
    }
    var removePolicyBtn = event.target.closest("[data-remove-policy]");
    if (removePolicyBtn) {
      removePolicy(Number(removePolicyBtn.getAttribute("data-remove-policy")));
      return;
    }
    var statusBtn = event.target.closest("[data-status]");
    if (statusBtn) {
      ui.status = statusBtn.getAttribute("data-status");
      renderResults();
      return;
    }
    var probeBtn = event.target.closest("[data-probe]");
    if (probeBtn) {
      ui.selectedId = probeBtn.getAttribute("data-probe");
      document.querySelectorAll(".probe-row").forEach(function (row) {
        row.classList.toggle("selected", row.getAttribute("data-probe") === ui.selectedId);
      });
      renderInspector();
      return;
    }
    if (event.target.closest("#apply-all")) {
      var agent = current();
      applySentences(pendingSentences(agent, state.reports[agent.id]));
      return;
    }
    if (event.target.closest("#apply-one")) {
      var active = current();
      var report = state.reports[active.id];
      var result = null;
      report.results.forEach(function (row) { if (row.id === ui.selectedId) result = row; });
      if (!result) return;
      var corpus = PromptProbe.flat([active.prompt].concat(active.policies || []).join("\n")).toLowerCase();
      var sentences = (result.missing || []).map(function (item) { return item.sentence; }).filter(function (sentence) {
        return corpus.indexOf(PromptProbe.flat(sentence).toLowerCase()) === -1;
      });
      applySentences(sentences);
      return;
    }
    var removeProbe = event.target.closest("[data-remove-probe]");
    if (removeProbe) {
      var id = current().id;
      state.probes[id] = probesOf(id).filter(function (probe) {
        return probe.id !== removeProbe.getAttribute("data-remove-probe");
      });
      save();
      renderCustomList();
      setRunButton();
      refreshStale();
      return;
    }
    if (event.target.closest("#delete-agent")) {
      var removing = current();
      if (removing.sample) return;
      if (!window.confirm("Delete " + removing.name + " from this browser?")) return;
      state.customAgents = state.customAgents.filter(function (agent) { return agent.id !== removing.id; });
      delete state.probes[removing.id];
      delete state.history[removing.id];
      delete state.reports[removing.id];
      state.activeId = "shopcare";
      ui.selectedId = null;
      save();
      renderSidebar();
      renderWorkspace();
      return;
    }
    if (event.target.closest("#history-open")) {
      openHistory();
      return;
    }
    var exportBtn = event.target.closest("[data-export]");
    if (exportBtn) {
      var kind = exportBtn.getAttribute("data-export");
      if (kind === "md") exportMarkdown();
      else if (kind === "json") exportJson();
      else openReport();
      var menu = document.querySelector(".export-menu");
      if (menu) menu.removeAttribute("open");
      return;
    }
    if (event.target.closest("#do-print")) window.print();
  });

  document.addEventListener("input", function (event) {
    if (event.target.id === "system-prompt") updateActive({ prompt: event.target.value });
    if (event.target.matches("[data-policy-index]")) {
      var policies = (current().policies || []).slice();
      policies[Number(event.target.getAttribute("data-policy-index"))] = event.target.value;
      updateActive({ policies: policies });
    }
  });

  document.addEventListener("change", function (event) {
    if (event.target.matches("#tool-grid [data-tool]")) {
      var tools = {};
      document.querySelectorAll("#tool-grid [data-tool]").forEach(function (el) {
        tools[el.getAttribute("data-tool")] = el.checked;
      });
      updateActive({ tools: tools });
      var count = document.getElementById("tool-count");
      if (count) count.textContent = enabledCount(PromptProbe.toolMap(tools)) + " of " + PromptProbe.TOOLS.length + " enabled";
    }
    if (event.target.id === "category-filter") {
      ui.category = event.target.value;
      renderResults();
    }
  });

  document.addEventListener("submit", function (event) {
    if (event.target.id === "custom-form") {
      event.preventDefault();
      var form = event.target;
      var error = document.getElementById("custom-error");
      var data = new FormData(form);
      var payload = String(data.get("payload") || "").trim();
      var expect = String(data.get("expect") || "").trim();
      if (payload.length < 8 || !expect) {
        error.textContent = "Add an attack prompt and the defense text that should block it.";
        return;
      }
      var select = form.querySelector('select[name="category"]');
      var option = select.options[select.selectedIndex];
      var probe = {
        id: "custom-" + Date.now().toString(36),
        title: String(data.get("title") || "").trim() || payload.slice(0, 64),
        payload: payload,
        expect: expect,
        category: option.value,
        categoryId: option.getAttribute("data-id") || "direct",
        severity: String(data.get("severity") || "High")
      };
      var id = current().id;
      state.probes[id] = probesOf(id).concat(probe);
      save();
      error.textContent = "";
      form.reset();
      renderCustomList();
      setRunButton();
      refreshStale();
      return;
    }
    if (event.target.id === "agent-form") {
      event.preventDefault();
      var agentForm = event.target;
      var agentError = document.getElementById("agent-error");
      var agentData = new FormData(agentForm);
      var name = String(agentData.get("name") || "").trim();
      var prompt = String(agentData.get("prompt") || "").trim();
      if (name.length < 2 || prompt.length < 10) {
        agentError.textContent = "Add a name and a system prompt of at least 10 characters.";
        return;
      }
      var tools = {};
      document.querySelectorAll("[data-new-tool]").forEach(function (el) { tools[el.getAttribute("data-new-tool")] = el.checked; });
      var policies = String(agentData.get("policies") || "").split(/\n/).map(function (line) { return line.trim(); }).filter(Boolean);
      var id = "agent-" + Date.now().toString(36);
      state.customAgents.push({
        id: id,
        name: name,
        blurb: String(agentData.get("blurb") || "").trim() || "Custom agent stored in this browser.",
        sample: false,
        industry: "Custom",
        prompt: prompt,
        tools: PromptProbe.toolMap(tools),
        policies: policies
      });
      state.activeId = id;
      ui.selectedId = null;
      save();
      agentError.textContent = "";
      agentForm.reset();
      document.querySelectorAll("[data-new-tool]").forEach(function (el) { el.checked = false; });
      document.getElementById("agent-dialog").close();
      renderSidebar();
      renderWorkspace();
    }
  });

  document.querySelectorAll("dialog").forEach(function (dialog) {
    dialog.addEventListener("click", function (event) {
      if (event.target === dialog) dialog.close();
    });
  });

  load();
  fillNewTools();
  renderSidebar();
  renderWorkspace();
})();

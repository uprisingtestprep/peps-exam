const ACCESS_CODE = "PEPS9000";
const OBSERVATION_SECONDS = 3 * 60;
const STATION_SECONDS = 15 * 60;

let CASES = [];
let SKILLS = {};
let CATEGORIES = [];
let currentCase = null;
let currentSkillKey = null;

let timerInterval = null;
let timerRemaining = OBSERVATION_SECONDS;
let timerPhase = "observation"; // "observation" | "station" | "done"
let timerEverStarted = false;

let skillTimerInterval = null;
let skillTimerRemaining = OBSERVATION_SECONDS;
let skillTimerPhase = "observation";

function $(id) { return document.getElementById(id); }

function showScreen(id) {
  ["gate-screen", "list-screen", "case-screen", "skill-screen"].forEach(s => {
    $(s).style.display = s === id ? "" : "none";
  });
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str || "";
  return div.innerHTML;
}

// ---------- Access gate ----------
function checkAccessCode() {
  const val = $("access-code-input").value.trim().toUpperCase();
  if (val === ACCESS_CODE) {
    sessionStorage.setItem("peps_access", "1");
    loadData();
  } else {
    $("gate-error").textContent = "Incorrect access code. Please check your book or listing for the code.";
  }
}

$("gate-submit").addEventListener("click", checkAccessCode);
$("access-code-input").addEventListener("keydown", e => {
  if (e.key === "Enter") checkAccessCode();
});

// ---------- Load ----------
async function loadData() {
  try {
    const [casesRes, skillsRes, catsRes] = await Promise.all([
      fetch("cases.json"), fetch("skills.json"), fetch("categories.json"),
    ]);
    CASES = await casesRes.json();
    SKILLS = await skillsRes.json();
    CATEGORIES = await catsRes.json();
    buildCategoryFilter();
    renderCaseList();
    renderSkillList();
    showScreen("list-screen");
  } catch (e) {
    $("gate-error").textContent = "Could not load practice data. Please refresh and try again.";
  }
}

function buildCategoryFilter() {
  const sel = $("filter-category");
  CATEGORIES.forEach(c => {
    const opt = document.createElement("option");
    opt.value = c.key;
    opt.textContent = c.label;
    sel.appendChild(opt);
  });
}

// ---------- Mode tabs ----------
document.querySelectorAll(".mode-tab").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".mode-tab").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    const mode = btn.dataset.mode;
    $("cases-panel").style.display = mode === "cases" ? "" : "none";
    $("skills-panel").style.display = mode === "skills" ? "" : "none";
  });
});

// ---------- Completion tracking ----------
function getCompletedSet(key) {
  try {
    return new Set(JSON.parse(localStorage.getItem(key) || "[]"));
  } catch (e) {
    return new Set();
  }
}
function markCompleted(key, id) {
  const set = getCompletedSet(key);
  set.add(id);
  localStorage.setItem(key, JSON.stringify([...set]));
}

// ---------- Case list ----------
function categoryLabel(key) {
  const c = CATEGORIES.find(c => c.key === key);
  return c ? c.label : key;
}

function renderCaseList() {
  const catFilter = $("filter-category").value;
  const completed = getCompletedSet("peps_completed_cases");
  const filtered = CASES.filter(c => !catFilter || c.category === catFilter);
  $("case-count").textContent = `${filtered.length} case${filtered.length === 1 ? "" : "s"}`;

  const container = $("case-list");
  container.innerHTML = "";
  filtered.forEach(c => {
    const card = document.createElement("div");
    card.className = "station-card" + (completed.has(c.id) ? " done" : "");
    card.innerHTML = `
      <div class="num">Case ${c.id}${completed.has(c.id) ? ' <span class="done-check">&#10003; Practiced</span>' : ""}</div>
      <div class="title">${escapeHtml(c.title)}</div>
      <div class="tags"><span class="tag">${escapeHtml(categoryLabel(c.category))}</span></div>`;
    card.addEventListener("click", () => openCase(c));
    container.appendChild(card);
  });
}

$("filter-category").addEventListener("change", renderCaseList);
$("back-from-case").addEventListener("click", () => {
  stopCaseTimer();
  renderCaseList();
  showScreen("list-screen");
});

// ---------- Skill list ----------
function renderSkillList() {
  const completed = getCompletedSet("peps_completed_skills");
  const container = $("skills-list");
  container.innerHTML = "";
  Object.keys(SKILLS).forEach(key => {
    const block = SKILLS[key];
    const card = document.createElement("div");
    card.className = "station-card" + (completed.has(key) ? " done" : "");
    card.innerHTML = `
      <div class="num">Skills Station${completed.has(key) ? ' <span class="done-check">&#10003; Practiced</span>' : ""}</div>
      <div class="title">${escapeHtml(block.label)}</div>
      <div class="tags">${block.skills.map(s => `<span class="tag">${escapeHtml(s.name)}</span>`).join("")}</div>`;
    card.addEventListener("click", () => openSkill(key));
    container.appendChild(card);
  });
}

$("back-from-skill").addEventListener("click", () => {
  stopSkillTimer();
  renderSkillList();
  showScreen("list-screen");
});

// ---------- Case detail ----------
function openCase(c) {
  currentCase = c;
  $("case-title-header").textContent = `Case ${c.id}: ${c.title}`;
  $("case-category-badge").textContent = categoryLabel(c.category);

  const ov = c.overview;
  const rosEntries = Object.entries(ov.ros)
    .map(([k, v]) => `${k.replace(/_/g, " ").replace(/\b\w/g, l => l.toUpperCase())}: ${escapeHtml(v)}`)
    .join(" &middot; ");
  $("case-overview").innerHTML = `
    <div class="overview-grid">
      <div><div class="field-label">Age</div><div class="field-value">${ov.age}</div></div>
      <div><div class="field-label">Biological Sex</div><div class="field-value">${escapeHtml(ov.biological_sex)}</div></div>
      <div><div class="field-label">Race</div><div class="field-value">${escapeHtml(ov.race)}</div></div>
      <div><div class="field-label">Ethnicity</div><div class="field-value">${escapeHtml(ov.ethnicity)}</div></div>
    </div>
    <p><strong>Chief Complaint:</strong> &ldquo;${escapeHtml(ov.chief_complaint)}&rdquo;</p>
    <p><strong>Current Medications:</strong> ${escapeHtml(ov.medications)}</p>
    <p class="ros-line"><strong>Review of Systems:</strong> ${rosEntries}</p>
  `;

  $("candidate-note").value = "";
  $("answer-section").style.display = "none";
  $("reveal-panel").style.display = "";

  resetCaseTimer();
  showScreen("case-screen");
  window.scrollTo(0, 0);
}

$("reveal-btn").addEventListener("click", () => {
  const c = currentCase;
  if (!c) return;

  if (!timerEverStarted || timerPhase !== "done") {
    const proceed = confirm(
      "You have not finished a full 3-minute observation plus 15-minute encounter timer yet. " +
      "On the real exam you get no feedback until the station ends. Reveal the model note now anyway?"
    );
    if (!proceed) return;
  }

  const cd = c.clinical_data;
  const cdRows = [];
  if (cd.pretest) cdRows.push(`<p><strong>Pretest:</strong> ${escapeHtml(cd.pretest)}</p>`);
  if (cd.refractive) cdRows.push(`<p><strong>Refractive:</strong> ${escapeHtml(cd.refractive)}</p>`);
  if (cd.anterior_segment_eval) cdRows.push(`<p><strong>Anterior Segment Eval:</strong> ${escapeHtml(cd.anterior_segment_eval)}</p>`);
  if (cd.posterior_segment_eval) cdRows.push(`<p><strong>Posterior Segment Eval:</strong> ${escapeHtml(cd.posterior_segment_eval)}</p>`);
  $("case-clinical-data").innerHTML = cdRows.join("");

  $("case-ancillary").innerHTML = (c.ancillary_tests || []).map(t => `
    <div class="ancillary-item">
      <strong>${escapeHtml(t.test_name)}</strong> — ${escapeHtml(t.expected_indication)}<br>
      <span class="muted">Result: ${escapeHtml(t.result)}</span>
    </div>`).join("");

  const p = c.model_plan;
  const a = c.model_assessment;
  let planHtml = `<p><strong>Assessment:</strong> ${escapeHtml(a.diagnosis)} (Location: ${escapeHtml(a.location)})</p>`;
  planHtml += `<p><strong>Treatment:</strong> ${escapeHtml(p.treatment)}</p>`;
  if (p.referrals) planHtml += `<p><strong>Referrals:</strong> ${escapeHtml(p.referrals)}</p>`;
  if (p.additional_testing) planHtml += `<p><strong>Additional Testing:</strong> ${escapeHtml(p.additional_testing)}</p>`;
  planHtml += `<p><strong>Patient Education:</strong> ${escapeHtml(p.patient_education)}</p>`;
  planHtml += `<p><strong>Return to Clinic:</strong> ${escapeHtml(p.return_to_clinic)}</p>`;
  $("case-model-note").innerHTML = planHtml;

  $("case-teaching-points").textContent = c.teaching_points;

  $("answer-section").style.display = "";
  $("reveal-panel").style.display = "none";
  markCompleted("peps_completed_cases", c.id);
});

// ---------- Case timer ----------
function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function resetCaseTimer() {
  stopCaseTimer();
  timerPhase = "observation";
  timerEverStarted = false;
  timerRemaining = OBSERVATION_SECONDS;
  $("timer-display").textContent = formatTime(timerRemaining);
  $("timer-display").className = "";
  $("timer-label").textContent = "Observation Period";
  $("timer-start").textContent = "Start Observation Timer";
  $("timer-start").disabled = false;
}

function stopCaseTimer() {
  if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
}

function caseTick() {
  timerRemaining--;
  if (timerRemaining <= 0) {
    if (timerPhase === "observation") {
      startCaseStationPhase();
    } else {
      timerPhase = "done";
      stopCaseTimer();
      $("timer-display").textContent = "0:00";
      $("timer-display").className = "done";
      $("timer-label").textContent = "Encounter Time Complete";
      $("timer-start").textContent = "Start Observation Timer";
      $("timer-start").disabled = false;
      return;
    }
  }
  $("timer-display").textContent = formatTime(timerRemaining);
  if (timerPhase === "station" && timerRemaining <= 60) {
    $("timer-display").className = "warning";
  }
}

function startCaseStationPhase() {
  timerPhase = "station";
  timerRemaining = STATION_SECONDS;
  $("timer-label").textContent = "Encounter Period";
  $("timer-display").className = "";
  $("timer-start").textContent = "Start Encounter Timer";
}

$("timer-start").addEventListener("click", () => {
  if (timerInterval) return;
  timerEverStarted = true;
  $("timer-start").disabled = true;
  timerInterval = setInterval(caseTick, 1000);
});
$("timer-reset").addEventListener("click", resetCaseTimer);
$("timer-skip").addEventListener("click", () => {
  timerEverStarted = true;
  stopCaseTimer();
  startCaseStationPhase();
  $("timer-display").textContent = formatTime(timerRemaining);
  $("timer-start").disabled = false;
});

// ---------- Skill detail ----------
function openSkill(key) {
  currentSkillKey = key;
  const block = SKILLS[key];
  $("skill-title-header").textContent = block.label;
  $("skill-overview").textContent = block.overview;

  const body = $("skill-body");
  body.innerHTML = "";
  block.skills.forEach((skill, idx) => {
    const div = document.createElement("div");
    div.className = "panel skill-block";
    div.innerHTML = `
      <h3>${escapeHtml(skill.name)}</h3>
      <p>${escapeHtml(skill.instructions)}</p>
      <div class="checklist-category">
        <h4 class="muted">Scored Items</h4>
        ${skill.items.map((item, itemIdx) => `
          <div class="checklist-item">
            <input type="checkbox" data-skill="${idx}" data-item="${itemIdx}">
            <label>${escapeHtml(item)}</label>
          </div>`).join("")}
      </div>
      <p class="muted"><strong>Technique Notes:</strong> ${escapeHtml(skill.technique_notes)}</p>
      <ul class="pitfall-list">${skill.common_pitfalls.map(p => `<li>${escapeHtml(p)}</li>`).join("")}</ul>
    `;
    body.appendChild(div);
  });

  body.querySelectorAll("input[type=checkbox]").forEach(cb => {
    cb.addEventListener("change", updateSkillTally);
  });
  updateSkillTally();

  resetSkillTimer();
  showScreen("skill-screen");
  window.scrollTo(0, 0);
  markCompleted("peps_completed_skills", key);
  renderSkillList();
}

function updateSkillTally() {
  const boxes = document.querySelectorAll("#skill-body input[type=checkbox]");
  const checked = [...boxes].filter(b => b.checked).length;
  $("skill-tally").textContent = `Partner self-score: ${checked} of ${boxes.length} scored items confirmed`;
}

// ---------- Skill timer ----------
function resetSkillTimer() {
  stopSkillTimer();
  skillTimerPhase = "observation";
  skillTimerRemaining = OBSERVATION_SECONDS;
  $("skill-timer-display").textContent = formatTime(skillTimerRemaining);
  $("skill-timer-display").className = "";
  $("skill-timer-label").textContent = "Observation Period";
  $("skill-timer-start").textContent = "Start Observation Timer";
  $("skill-timer-start").disabled = false;
}

function stopSkillTimer() {
  if (skillTimerInterval) { clearInterval(skillTimerInterval); skillTimerInterval = null; }
}

function skillTick() {
  skillTimerRemaining--;
  if (skillTimerRemaining <= 0) {
    if (skillTimerPhase === "observation") {
      startSkillStationPhase();
    } else {
      skillTimerPhase = "done";
      stopSkillTimer();
      $("skill-timer-display").textContent = "0:00";
      $("skill-timer-display").className = "done";
      $("skill-timer-label").textContent = "Station Time Complete";
      $("skill-timer-start").textContent = "Start Observation Timer";
      $("skill-timer-start").disabled = false;
      return;
    }
  }
  $("skill-timer-display").textContent = formatTime(skillTimerRemaining);
  if (skillTimerPhase === "station" && skillTimerRemaining <= 60) {
    $("skill-timer-display").className = "warning";
  }
}

function startSkillStationPhase() {
  skillTimerPhase = "station";
  skillTimerRemaining = STATION_SECONDS;
  $("skill-timer-label").textContent = "Station Period";
  $("skill-timer-display").className = "";
  $("skill-timer-start").textContent = "Start Station Timer";
}

$("skill-timer-start").addEventListener("click", () => {
  if (skillTimerInterval) return;
  $("skill-timer-start").disabled = true;
  skillTimerInterval = setInterval(skillTick, 1000);
});
$("skill-timer-reset").addEventListener("click", resetSkillTimer);
$("skill-timer-skip").addEventListener("click", () => {
  stopSkillTimer();
  startSkillStationPhase();
  $("skill-timer-display").textContent = formatTime(skillTimerRemaining);
  $("skill-timer-start").disabled = false;
});

// ---------- Print partner checklist ----------
$("print-partner-btn").addEventListener("click", () => {
  const block = SKILLS[currentSkillKey];
  if (!block) return;
  const skillsHtml = block.skills.map(skill => `
    <h2>${escapeHtml(skill.name)}</h2>
    <p>${escapeHtml(skill.instructions)}</p>
    ${skill.items.map(item => `<div>&#9633; ${escapeHtml(item)}</div>`).join("")}
  `).join("<hr>");
  $("print-area").innerHTML = `
    <h1>${escapeHtml(block.label)}</h1>
    <p>${escapeHtml(block.overview)}</p>
    <hr>
    ${skillsHtml}
  `;
  window.print();
});

// ---------- Init ----------
if (sessionStorage.getItem("peps_access") === "1") {
  loadData();
}

const studentForm = document.querySelector("#student-form");
const studentNameInput = document.querySelector("#student-name");
const attendanceDateInput = document.querySelector("#attendance-date");
const rosterList = document.querySelector("#roster-list");
const attendanceList = document.querySelector("#attendance-list");
const reportList = document.querySelector("#report-list");
const installButton = document.querySelector("#install-button");
const authPanel = document.querySelector("#auth-panel");
const authForm = document.querySelector("#auth-form");
const authMessage = document.querySelector("#auth-message");
const appContent = document.querySelector("#app-content");
const appMessage = document.querySelector("#app-message");
const sectionSelect = document.querySelector("#section-select");
const sectionForm = document.querySelector("#section-form");
const sectionNameInput = document.querySelector("#section-name");
const bulkNamesInput = document.querySelector("#bulk-student-names");
const listFileInput = document.querySelector("#student-list-file");
const csvFileName = document.querySelector("#csv-file-name");
const bulkImportPreview = document.querySelector("#bulk-import-preview");
const bulkImportSummary = document.querySelector("#bulk-import-summary");
const confirmImportButton = document.querySelector("#confirm-import");
const importNamesDetails = document.querySelector("#import-names-details");
const importNamesList = document.querySelector("#import-names-list");
const deleteSectionButton = document.querySelector("#delete-section-button");
const studentSearchInput = document.querySelector("#student-search");
const undoAllButton = document.querySelector("#undo-all-button");
const STORAGE_KEY = "student-attendance-monitor-v1";
// Default class roster shown to every account on its first sign-in.
const STARTER_CLASSMATES = [
  "Abegail Bartolome",
  "Abie Kaye Balmores Caasi",
  "Al Du",
  "Angelica Carolino",
  "Ashley Joyy",
  "Bagumbayan Erick",
  "Carla",
  "Dengelyn Soriano Ramos",
  "Denielle Valdez",
  "Dennis Retorio",
  "Dustein Solomon",
  "Emmanuel Lagunlin",
  "Gabriel Angelo Harbort",
  "Geraldine",
  "Hayden Marby Reyes Balitao",
  "James Armin Suarez",
  "Jasmin Astrande",
  "Jay Pee",
  "Jay-Ar M. Zaplan",
  "Jaypee Aguado",
  "Jericho Andaya",
  "Jesse Brian Talla",
  "John Michael Abrabarar",
  "JohnCarlo Cervantes",
  "Joshua Sandoval Taguinrin",
  "Kathy Ferrer",
  "Kenette Lopez",
  "Kent Ariel Fabia",
  "Kurt Darren Reanzares",
  "Larry Santos",
  "Liam F. Mangonon",
  "Mark Gomez",
  "Merlita De Vera",
  "Mitch Lafarou De Guzmn",
  "Pauline Consul Camero",
  "Prynz Hayden",
  "Reycel Ghen B. Cabaloza",
  "Sam Rafols",
  "Sandro Mar Sarmiento",
  "Sunshine Caguioa Malicdem",
  "Tiffany Zena A. Jose",
  "Welvie Imburnal"
];
let installPrompt = null;
let supabaseClient = null;
let currentUser = null;
let activeUserId = null;
let realtimeChannel = null;
let data = { sections: [], students: [], records: {} };
let currentSectionId = null;
let bulkImportNames = [];
const pageSize = 10;
const listPages = { roster: 1, attendance: 1, report: 1 };

function todayLocal() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function setAuthMessage(message, isError = false) {
  authMessage.textContent = message;
  authMessage.classList.toggle("error", isError);
}

function showAppMessage(message) {
  appMessage.textContent = message;
  appMessage.hidden = !message;
}

function loadLegacyData() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    return {
      students: Array.isArray(saved.students) ? saved.students : [],
      records: saved.records && typeof saved.records === "object" ? saved.records : {}
    };
  } catch {
    return { students: [], records: {} };
  }
}

async function importLegacyDataIfNeeded() {
  const { data: setting, error: settingError } = await supabaseClient
    .from("attendance_settings").select("legacy_imported,starter_roster_seeded").eq("user_id", currentUser.id).maybeSingle();
  if (settingError) throw settingError;

  let { data: sections, error: sectionsError } = await supabaseClient
    .from("attendance_sections").select("id,name").eq("user_id", currentUser.id).order("name");
  if (sectionsError) throw sectionsError;
  let defaultSection = sections.find(section => section.name.toLocaleLowerCase() === "bsit-e");
  if (!defaultSection) {
    const { data: createdSection, error: createSectionError } = await supabaseClient
      .from("attendance_sections").insert({ user_id: currentUser.id, name: "BSIT-E" }).select("id,name").single();
    if (createSectionError) throw createSectionError;
    defaultSection = createdSection;
    sections = [...sections, createdSection];
  }

  let { data: cloudStudents, error: studentsError } = await supabaseClient
    .from("attendance_students").select("id,name,section_id").eq("user_id", currentUser.id);
  if (studentsError) throw studentsError;

  if (!setting?.legacy_imported && !cloudStudents.length) {
    const legacy = loadLegacyData();
    const names = [...new Set(legacy.students.map(student => String(student.name || "").trim()).filter(Boolean))];
    if (names.length) {
      const { data: insertedStudents, error: insertError } = await supabaseClient
        .from("attendance_students").insert(names.map(name => ({ name, user_id: currentUser.id, section_id: defaultSection.id }))).select("id,name");
      if (insertError) throw insertError;
      const idByName = new Map(insertedStudents.map(student => [student.name.toLocaleLowerCase(), student.id]));
      const idByOldId = new Map(legacy.students.map(student => [String(student.id), idByName.get(String(student.name).trim().toLocaleLowerCase())]));
      const attendanceRows = [];
      for (const [attendanceDate, day] of Object.entries(legacy.records)) {
        for (const [oldId, status] of Object.entries(day || {})) {
          const studentId = idByOldId.get(String(oldId));
          if (studentId && (status === "present" || status === "excused" || status === "absent")) {
            attendanceRows.push({ user_id: currentUser.id, student_id: studentId, attendance_date: attendanceDate, status });
          }
        }
      }
      if (attendanceRows.length) {
        const { error: recordError } = await supabaseClient.from("attendance_records").upsert(attendanceRows, { onConflict: "student_id,attendance_date" });
        if (recordError) throw recordError;
      }
    }
  }

  if (!setting?.starter_roster_seeded) {
    // Refresh after any legacy import so names are not inserted twice.
    const { data: refreshedStudents, error: refreshError } = await supabaseClient
      .from("attendance_students").select("id,name,section_id").eq("user_id", currentUser.id);
    if (refreshError) throw refreshError;
    cloudStudents = refreshedStudents || [];
    const existingNames = new Set(cloudStudents.filter(student => student.section_id === defaultSection.id)
      .map(student => student.name.trim().toLocaleLowerCase()));
    const missingNames = STARTER_CLASSMATES.filter(name => !existingNames.has(name.toLocaleLowerCase()));
    if (missingNames.length) {
      const { error: seedError } = await supabaseClient.from("attendance_students")
        .insert(missingNames.map(name => ({ name, user_id: currentUser.id, section_id: defaultSection.id })));
      if (seedError) throw seedError;
    }
  }

  const { error: saveSettingError } = await supabaseClient.from("attendance_settings").upsert({
    user_id: currentUser.id,
    legacy_imported: true,
    starter_roster_seeded: true
  });
  if (saveSettingError) throw saveSettingError;
}

async function loadUserData() {
  const [{ data: sections, error: sectionsError }, { data: students, error: studentsError }, { data: records, error: recordsError }] = await Promise.all([
    supabaseClient.from("attendance_sections").select("id,name").eq("user_id", currentUser.id).order("name"),
    supabaseClient.from("attendance_students").select("id,name,section_id").eq("user_id", currentUser.id).order("name"),
    supabaseClient.from("attendance_records").select("student_id,attendance_date,status").eq("user_id", currentUser.id).order("attendance_date")
  ]);
  if (sectionsError) throw sectionsError;
  if (studentsError) throw studentsError;
  if (recordsError) throw recordsError;
  data.sections = sections || [];
  data.students = students || [];
  if (!data.sections.some(section => section.id === currentSectionId)) {
    currentSectionId = data.sections[0]?.id || null;
  }
  data.records = {};
  for (const record of records || []) {
    if (!data.records[record.attendance_date]) data.records[record.attendance_date] = {};
    data.records[record.attendance_date][record.student_id] = record.status;
  }
  render();
}

function lastNameSortParts(fullName) {
  const name = String(fullName || "").trim();
  if (name.includes(",")) {
    const [surname, ...given] = name.split(",");
    return [surname.trim(), given.join(" ").trim()];
  }
  const suffixes = new Set(["jr", "jr.", "sr", "sr.", "ii", "iii", "iv"]);
  const parts = name.split(/\s+/).filter(Boolean);
  while (parts.length > 1 && suffixes.has(parts[parts.length - 1].toLocaleLowerCase())) parts.pop();
  if (!parts.length) return ["", ""];
  const particles = new Set(["de", "del", "dela", "da", "dos", "van", "von", "san", "santa"]);
  let familyStart = parts.length - 1;
  if (parts.length >= 3 && parts[parts.length - 3].toLocaleLowerCase() === "de" && parts[parts.length - 2].toLocaleLowerCase() === "la") {
    familyStart = parts.length - 3;
  } else if (parts.length >= 2 && particles.has(parts[parts.length - 2].toLocaleLowerCase())) {
    familyStart = parts.length - 2;
  }
  return [parts.slice(familyStart).join(" "), parts.slice(0, familyStart).join(" ")];
}

function selectedStudents() {
  return data.students.filter(student => student.section_id === currentSectionId)
    .sort((a, b) => {
      const [lastA, firstA] = lastNameSortParts(a.name);
      const [lastB, firstB] = lastNameSortParts(b.name);
      return lastA.localeCompare(lastB, undefined, { sensitivity: "base" })
        || firstA.localeCompare(firstB, undefined, { sensitivity: "base" });
    });
}

function filteredStudents() {
  const query = studentSearchInput.value.trim().toLocaleLowerCase();
  if (!query) return selectedStudents();
  return selectedStudents().filter(student => student.name.toLocaleLowerCase().includes(query)
    || displayNameLastFirst(student.name).toLocaleLowerCase().includes(query));
}

function pageItems(kind, students) {
  const pageCount = Math.max(1, Math.ceil(students.length / pageSize));
  listPages[kind] = Math.min(Math.max(1, listPages[kind]), pageCount);
  const start = (listPages[kind] - 1) * pageSize;
  return students.slice(start, start + pageSize);
}

function renderPagination(kind, total) {
  const host = document.querySelector(`#${kind}-pagination`);
  host.replaceChildren();
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  listPages[kind] = Math.min(Math.max(1, listPages[kind]), pageCount);
  if (pageCount <= 1) {
    host.hidden = true;
    return;
  }
  host.hidden = false;
  const back = document.createElement("button");
  back.type = "button";
  back.textContent = "Back";
  back.disabled = listPages[kind] === 1;
  back.addEventListener("click", () => { listPages[kind] -= 1; render(); });
  const page = document.createElement("span");
  page.textContent = `Page ${listPages[kind]} of ${pageCount}`;
  const next = document.createElement("button");
  next.type = "button";
  next.textContent = "Next";
  next.disabled = listPages[kind] >= pageCount;
  next.addEventListener("click", () => { listPages[kind] += 1; render(); });
  host.append(back, page, next);
}

function displayNameLastFirst(fullName) {
  const [surname, givenNames] = lastNameSortParts(fullName);
  return givenNames ? `${surname}, ${givenNames}` : surname;
}

async function addSection(name) {
  const normalized = name.trim();
  if (!normalized || !currentUser) return;
  if (data.sections.some(section => section.name.toLocaleLowerCase() === normalized.toLocaleLowerCase())) {
    showAppMessage("That section already exists.");
    return;
  }
  const { data: section, error } = await supabaseClient.from("attendance_sections")
    .insert({ user_id: currentUser.id, name: normalized }).select("id,name").single();
  if (error) return showAppMessage(`Could not add section: ${error.message}`);
  data.sections.push(section);
  data.sections.sort((a, b) => a.name.localeCompare(b.name));
  currentSectionId = section.id;
  render();
  showAppMessage(`${section.name} section created. Add its students to the roster.`);
}

function startRealtimeUpdates() {
  if (realtimeChannel) supabaseClient.removeChannel(realtimeChannel);
  realtimeChannel = supabaseClient.channel(`attendance-${currentUser.id}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "attendance_sections", filter: `user_id=eq.${currentUser.id}` }, () => loadUserData())
    .on("postgres_changes", { event: "*", schema: "public", table: "attendance_students", filter: `user_id=eq.${currentUser.id}` }, () => loadUserData())
    .on("postgres_changes", { event: "*", schema: "public", table: "attendance_records", filter: `user_id=eq.${currentUser.id}` }, () => loadUserData())
    .subscribe();
}

async function activateUser(user) {
  if (!user || activeUserId === user.id) return;
  currentUser = user;
  activeUserId = user.id;
  authPanel.hidden = true;
  appContent.hidden = false;
  document.querySelector("#account-email").textContent = user.email || "Signed-in account";
  showAppMessage("Loading your saved attendance records…");
  try {
    await importLegacyDataIfNeeded();
    await loadUserData();
    startRealtimeUpdates();
    showAppMessage("Your attendance records are saved to your account.");
  } catch (error) {
    activeUserId = null;
    appContent.hidden = true;
    authPanel.hidden = false;
    setAuthMessage(`Could not load your attendance database: ${error.message}`, true);
  }
}

async function initializeApp() {
  const config = window.SUPABASE_CONFIG;
  if (!window.supabase?.createClient || !config?.url || !config?.publishableKey || config.url.includes("YOUR_PROJECT")) {
    setAuthMessage("Database setup is not finished. Add your Supabase Project URL and Publishable key in supabase-config.js.", true);
    return;
  }
  supabaseClient = window.supabase.createClient(config.url, config.publishableKey);
  supabaseClient.auth.onAuthStateChange((_event, session) => {
    window.setTimeout(() => {
      if (session?.user) {
        activateUser(session.user);
      } else {
        currentUser = null;
        activeUserId = null;
        if (realtimeChannel) supabaseClient.removeChannel(realtimeChannel);
        realtimeChannel = null;
        appContent.hidden = true;
        authPanel.hidden = false;
      }
    }, 0);
  });
  const { data: sessionData, error } = await supabaseClient.auth.getSession();
  if (error) setAuthMessage(error.message, true);
  else if (sessionData.session?.user) await activateUser(sessionData.session.user);
}

function attendanceStats(studentId) {
  let present = 0;
  let marked = 0;
  let excused = 0;
  let absent = 0;
  for (const day of Object.values(data.records)) {
    const value = day[studentId];
    if (value === "present" || value === "absent" || value === "excused") {
      marked += 1;
      if (value === "present") present += 1;
      if (value === "absent") absent += 1;
      if (value === "excused") excused += 1;
    }
  }
  const rateDenominator = present + absent;
  return { present, absent, excused, marked, rate: rateDenominator ? Math.round((present / rateDenominator) * 100) : null };
}

function renderRoster() {
  rosterList.replaceChildren();
  const allStudents = selectedStudents();
  const students = filteredStudents();
  document.querySelector("#roster-total").textContent = `${allStudents.length} ${allStudents.length === 1 ? "student" : "students"}`;
  if (!students.length) {
    const empty = document.createElement("p");
    empty.className = "empty-roster";
    empty.textContent = allStudents.length ? "No students match your search." : "No students yet. Add names to start taking attendance.";
    rosterList.append(empty);
    renderPagination("roster", 0);
    return;
  }
  pageItems("roster", students).forEach(student => {
    const row = document.createElement("div");
    row.className = "student-row";
    const name = document.createElement("span");
    name.className = "student-name";
    name.textContent = displayNameLastFirst(student.name);
    const remove = document.createElement("button");
    remove.className = "delete-student";
    remove.type = "button";
    remove.textContent = "×";
    remove.setAttribute("aria-label", `Remove ${student.name}`);
    remove.title = "Delete this student from the selected section";
    remove.addEventListener("click", () => removeStudent(student.id));
    row.append(name, remove);
    rosterList.append(row);
  });
  renderPagination("roster", students.length);
}

function renderAttendance() {
  attendanceList.replaceChildren();
  const record = data.records[attendanceDateInput.value] || {};
  const students = selectedStudents();
  const present = students.filter(student => record[student.id] === "present").length;
  const excused = students.filter(student => record[student.id] === "excused").length;
  const absent = students.filter(student => record[student.id] === "absent").length;
  document.querySelector("#present-count").textContent = String(present);
  document.querySelector("#excused-count").textContent = String(excused);
  document.querySelector("#absent-count").textContent = String(absent);
  document.querySelector("#not-marked-count").textContent = String(Math.max(0, students.length - present - excused - absent));
  const marked = present + absent;
  document.querySelector("#class-rate").textContent = marked ? `${Math.round((present / marked) * 100)}%` : "—";
  undoAllButton.disabled = !students.some(student => record[student.id]);

  const visibleStudents = filteredStudents();
  if (!visibleStudents.length) {
    const empty = document.createElement("p");
    empty.className = "empty-attendance";
    empty.textContent = students.length ? "No students match your search." : "Add students to begin today's roll call.";
    attendanceList.append(empty);
    renderPagination("attendance", 0);
    return;
  }
  pageItems("attendance", visibleStudents).forEach(student => {
    const row = document.createElement("div");
    row.className = "attendance-row";
    const name = document.createElement("span");
    name.className = "attendance-student";
    name.textContent = displayNameLastFirst(student.name);
    const actions = document.createElement("div");
    actions.className = "attendance-actions";
    for (const status of ["present", "excused", "absent"]) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `attendance-choice ${status}${record[student.id] === status ? " selected" : ""}`;
      button.textContent = status === "present" ? "Present" : status === "excused" ? "Excused" : "Absent";
      button.setAttribute("aria-pressed", String(record[student.id] === status));
      button.addEventListener("click", () => setAttendance(student.id, status));
      actions.append(button);
    }
    const undoButton = document.createElement("button");
    undoButton.type = "button";
    undoButton.className = "attendance-choice undo-choice";
    undoButton.textContent = "Undo";
    undoButton.disabled = !record[student.id];
    undoButton.setAttribute("aria-label", `Undo attendance mark for ${student.name}`);
    undoButton.addEventListener("click", () => clearAttendance(student.id));
    actions.append(undoButton);
    row.append(name, actions);
    attendanceList.append(row);
  });
  renderPagination("attendance", visibleStudents.length);
}

function renderReport() {
  reportList.replaceChildren();
  const allStudents = selectedStudents();
  const students = filteredStudents();
  if (!students.length) {
    const empty = document.createElement("p");
    empty.className = "empty-report";
    empty.textContent = allStudents.length ? "No students match your search." : "Attendance percentages will appear after you add students and record attendance.";
    reportList.append(empty);
    renderPagination("report", 0);
    return;
  }
  pageItems("report", students).forEach(student => {
    const stats = attendanceStats(student.id);
    const row = document.createElement("div");
    row.className = `report-row${stats.rate !== null && stats.rate < 75 ? " low-rate" : ""}`;
    const name = document.createElement("span");
    name.className = "report-name";
    name.textContent = displayNameLastFirst(student.name);
    const present = document.createElement("span");
    present.className = "report-metric";
    present.textContent = `${stats.present} present`;
    const excused = document.createElement("span");
    excused.className = "report-metric";
    excused.textContent = `${stats.excused} excused`;
    const days = document.createElement("span");
    days.className = "report-metric";
    days.textContent = `${stats.marked} days recorded`;
    const rateWrap = document.createElement("div");
    rateWrap.className = "rate-wrap";
    const bar = document.createElement("div");
    bar.className = "rate-bar";
    const fill = document.createElement("span");
    fill.style.width = `${stats.rate || 0}%`;
    bar.append(fill);
    const rate = document.createElement("span");
    rate.className = "rate-number";
    rate.textContent = stats.rate === null ? "—" : `${stats.rate}%`;
    rateWrap.append(bar, rate);
    row.append(name, present, excused, days, rateWrap);
    reportList.append(row);
  });
  renderPagination("report", students.length);
}

function render() {
  sectionSelect.replaceChildren();
  data.sections.forEach(section => {
    const option = document.createElement("option");
    option.value = section.id;
    option.textContent = section.name;
    option.selected = section.id === currentSectionId;
    sectionSelect.append(option);
  });
  sectionSelect.disabled = !data.sections.length;
  deleteSectionButton.disabled = !currentSectionId;
  document.querySelector("#student-count").textContent = String(selectedStudents().length);
  renderRoster();
  renderAttendance();
  renderReport();
}

async function addStudent(name) {
  const normalized = name.trim();
  if (!normalized || !currentUser || !currentSectionId) return;
  if (selectedStudents().some(student => student.name.trim().toLocaleLowerCase() === normalized.toLocaleLowerCase())) {
    showAppMessage("That student is already on the roster.");
    return;
  }
  const { data: student, error } = await supabaseClient.from("attendance_students")
    .insert({ user_id: currentUser.id, section_id: currentSectionId, name: normalized }).select("id,name,section_id").single();
  if (error) return showAppMessage(`Could not add student: ${error.message}`);
  data.students.push(student);
  data.students.sort((a, b) => a.name.localeCompare(b.name));
  render();
  showAppMessage("Student added and saved to your account.");
}

function previewStudentImport() {
  const pastedNames = bulkNamesInput.value
    .split(/[\r\n\t;|]+/)
    .map(name => name.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
    .filter(Boolean);
  const seen = new Set(selectedStudents().map(student => student.name.trim().toLocaleLowerCase()));
  bulkImportNames = [];
  let skipped = 0;
  for (const name of pastedNames) {
    const key = name.toLocaleLowerCase();
    if (seen.has(key)) {
      skipped += 1;
      continue;
    }
    seen.add(key);
    bulkImportNames.push(name);
  }
  const limited = bulkImportNames.length > 250;
  if (limited) bulkImportNames = bulkImportNames.slice(0, 250);
  bulkImportPreview.hidden = false;
  importNamesList.replaceChildren();
  bulkImportNames.forEach(name => {
    const item = document.createElement("li");
    item.textContent = displayNameLastFirst(name);
    importNamesList.append(item);
  });
  importNamesDetails.hidden = !bulkImportNames.length;
  importNamesDetails.open = false;
  const limitNote = limited ? " Only the first 250 new names will be imported." : "";
  bulkImportSummary.textContent = `${bulkImportNames.length} new name${bulkImportNames.length === 1 ? "" : "s"} ready; ${skipped} duplicate entr${skipped === 1 ? "y" : "ies"} skipped.${limitNote}`;
  confirmImportButton.disabled = !bulkImportNames.length;
  confirmImportButton.textContent = `Import ${bulkImportNames.length} name${bulkImportNames.length === 1 ? "" : "s"}`;
}

function isNameHeader(value) {
  return /^(student'?s?\s+)?(full\s+|first\s+|last\s+|middle\s+)?names?$/i.test(String(value || "").trim());
}

async function extractNamesFromFile(file) {
  const extension = file.name.toLocaleLowerCase().split(".").pop();
  if (["xlsx", "xls", "csv"].includes(extension)) {
    if (!window.XLSX) throw new Error("The spreadsheet reader did not load. Check your internet connection and try again.");
    const workbook = window.XLSX.read(await file.arrayBuffer(), { type: "array" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!sheet) throw new Error("The spreadsheet has no readable sheet.");
    const rows = window.XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: false });
    if (!rows.length) return [];
    const headerRowIndex = rows.slice(0, 5).findIndex(row => row.some(isNameHeader));
    const header = headerRowIndex >= 0 ? rows[headerRowIndex].map(cell => String(cell || "").trim()) : [];
    const completeNameColumn = header.findIndex(value => /^(student'?s?\s+)?(full\s+)?name$/i.test(value));
    const nameColumns = completeNameColumn >= 0
      ? [completeNameColumn]
      : header.map((value, index) => /^(first|middle|last)\s+name$/i.test(value) ? index : -1).filter(index => index >= 0);
    const start = headerRowIndex >= 0 ? headerRowIndex + 1 : 0;
    return rows.slice(start).map(row => {
      if (nameColumns.length) return nameColumns.map(index => String(row[index] || "").trim()).filter(Boolean).join(" ");
      return row.map(cell => String(cell || "").trim()).filter(value => value && !/^\d+$/.test(value)).join(" ");
    }).filter(Boolean);
  }
  if (extension === "docx") {
    if (!window.mammoth) throw new Error("The Word reader did not load. Check your internet connection and try again.");
    const result = await window.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return result.value.split(/[\r\n\t;,|]+/).map(text => text.trim()).filter(Boolean);
  }
  if (extension === "txt") {
    return (await file.text()).replace(/^\uFEFF/, "").split(/[\r\n\t;,|]+/).map(text => text.trim()).filter(Boolean);
  }
  throw new Error("Choose an Excel workbook (.xlsx or .xls), a Word document (.docx), or a text file (.txt).");
}

listFileInput.addEventListener("change", async () => {
  const file = listFileInput.files?.[0];
  if (!file) return;
  try {
    bulkNamesInput.value = (await extractNamesFromFile(file)).join("\n");
    csvFileName.textContent = `Selected: ${file.name}`;
    csvFileName.hidden = false;
    document.querySelector(".bulk-import").open = true;
    previewStudentImport();
  } catch (error) {
    showAppMessage(`Could not read this file: ${error.message}`);
    listFileInput.value = "";
  }
});

bulkNamesInput.addEventListener("input", () => {
  if (csvFileName.hidden) return;
  listFileInput.value = "";
  csvFileName.hidden = true;
});

async function importStudentList() {
  if (!currentUser || !currentSectionId || !bulkImportNames.length) return;
  const names = [...bulkImportNames];
  confirmImportButton.disabled = true;
  confirmImportButton.textContent = "Importing…";
  const { data: importedStudents, error } = await supabaseClient.from("attendance_students")
    .insert(names.map(name => ({ user_id: currentUser.id, section_id: currentSectionId, name })))
    .select("id,name,section_id");
  if (error) {
    showAppMessage(`Could not import names: ${error.message}`);
    previewStudentImport();
    return;
  }
  data.students.push(...(importedStudents || []));
  data.students.sort((a, b) => a.name.localeCompare(b.name));
  bulkNamesInput.value = "";
  listFileInput.value = "";
  csvFileName.hidden = true;
  bulkImportNames = [];
  bulkImportPreview.hidden = true;
  importNamesDetails.hidden = true;
  render();
  showAppMessage(`${importedStudents.length} student${importedStudents.length === 1 ? "" : "s"} added to this section.`);
}

async function deleteCurrentSection() {
  const section = data.sections.find(item => item.id === currentSectionId);
  if (!section || !currentUser) return;
  const count = data.students.filter(student => student.section_id === section.id).length;
  const details = count ? ` This will also permanently delete ${count} student${count === 1 ? "" : "s"} and their attendance records.` : "";
  if (!window.confirm(`Delete the ${section.name} section?${details}`)) return;
  deleteSectionButton.disabled = true;
  const { error } = await supabaseClient.from("attendance_sections").delete()
    .eq("id", section.id).eq("user_id", currentUser.id);
  deleteSectionButton.disabled = false;
  if (error) return showAppMessage(`Could not delete section: ${error.message}`);
  const removedIds = new Set(data.students.filter(student => student.section_id === section.id).map(student => student.id));
  data.students = data.students.filter(student => student.section_id !== section.id);
  data.sections = data.sections.filter(item => item.id !== section.id);
  for (const day of Object.values(data.records)) for (const id of removedIds) delete day[id];
  currentSectionId = data.sections[0]?.id || null;
  render();
  showAppMessage(`${section.name} section deleted.`);
}

async function removeStudent(id) {
  const student = data.students.find(item => item.id === id);
  const sectionName = data.sections.find(section => section.id === currentSectionId)?.name || "this section";
  if (!student || !window.confirm(`Delete ${student.name} from ${sectionName}? Their attendance history will also be deleted.`)) return;
  const { error } = await supabaseClient.from("attendance_students").delete().eq("id", id).eq("user_id", currentUser.id);
  if (error) return showAppMessage(`Could not remove student: ${error.message}`);
  data.students = data.students.filter(item => item.id !== id);
  for (const day of Object.values(data.records)) delete day[id];
  render();
  showAppMessage("Student and attendance history removed.");
}

async function setAttendance(id, status) {
  const attendanceDate = attendanceDateInput.value;
  const { error } = await supabaseClient.from("attendance_records").upsert({
    user_id: currentUser.id,
    student_id: id,
    attendance_date: attendanceDate,
    status
  }, { onConflict: "student_id,attendance_date" });
  if (error) return showAppMessage(`Could not save attendance: ${error.message}`);
  if (!data.records[attendanceDate]) data.records[attendanceDate] = {};
  data.records[attendanceDate][id] = status;
  render();
  showAppMessage("Attendance saved to your account.");
}

async function clearAttendance(id) {
  const attendanceDate = attendanceDateInput.value;
  const { error } = await supabaseClient.from("attendance_records").delete()
    .eq("user_id", currentUser.id)
    .eq("student_id", id)
    .eq("attendance_date", attendanceDate);
  if (error) return showAppMessage(`Could not undo attendance: ${error.message}`);
  if (data.records[attendanceDate]) delete data.records[attendanceDate][id];
  render();
  showAppMessage("Attendance mark cleared for this date.");
}

async function undoAllAttendance() {
  const students = selectedStudents();
  const attendanceDate = attendanceDateInput.value;
  const record = data.records[attendanceDate] || {};
  const markedStudents = students.filter(student => record[student.id]);
  if (!currentUser || !markedStudents.length) return;
  const sectionName = data.sections.find(section => section.id === currentSectionId)?.name || "this section";
  if (!window.confirm(`Undo all attendance marks for ${sectionName} on ${attendanceDate}?`)) return;
  undoAllButton.disabled = true;
  const { error } = await supabaseClient.from("attendance_records").delete()
    .eq("user_id", currentUser.id)
    .eq("attendance_date", attendanceDate)
    .in("student_id", markedStudents.map(student => student.id));
  if (error) {
    undoAllButton.disabled = false;
    return showAppMessage(`Could not undo all marks: ${error.message}`);
  }
  for (const student of markedStudents) delete record[student.id];
  render();
  showAppMessage(`All marks cleared for ${sectionName} on ${attendanceDate}.`);
}

studentForm.addEventListener("submit", async event => {
  event.preventDefault();
  await addStudent(studentNameInput.value);
  studentForm.reset();
  studentNameInput.focus();
});

document.querySelector("#preview-import").addEventListener("click", previewStudentImport);
confirmImportButton.addEventListener("click", importStudentList);

sectionForm.addEventListener("submit", async event => {
  event.preventDefault();
  await addSection(sectionNameInput.value);
  sectionForm.reset();
  sectionNameInput.focus();
});

sectionSelect.addEventListener("change", () => {
  currentSectionId = sectionSelect.value || null;
  Object.keys(listPages).forEach(key => { listPages[key] = 1; });
  render();
});

studentSearchInput.addEventListener("input", () => {
  Object.keys(listPages).forEach(key => { listPages[key] = 1; });
  render();
});

deleteSectionButton.addEventListener("click", deleteCurrentSection);

attendanceDateInput.value = todayLocal();
attendanceDateInput.addEventListener("change", renderAttendance);
document.querySelector("#mark-all-present").addEventListener("click", async () => {
  const students = selectedStudents();
  if (!currentUser || !students.length) return;
  const attendanceDate = attendanceDateInput.value;
  const rows = students.map(student => ({ user_id: currentUser.id, student_id: student.id, attendance_date: attendanceDate, status: "present" }));
  const { error } = await supabaseClient.from("attendance_records").upsert(rows, { onConflict: "student_id,attendance_date" });
  if (error) return showAppMessage(`Could not save attendance: ${error.message}`);
  if (!data.records[attendanceDate]) data.records[attendanceDate] = {};
  students.forEach(student => { data.records[attendanceDate][student.id] = "present"; });
  render();
  showAppMessage("All students marked present and saved.");
});

undoAllButton.addEventListener("click", undoAllAttendance);

authForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (!supabaseClient) {
    setAuthMessage("Add the Supabase URL and Publishable key first.", true);
    return;
  }
  const email = document.querySelector("#auth-email").value.trim();
  const password = document.querySelector("#auth-password").value;
  const action = event.submitter?.dataset.authAction;
  setAuthMessage("Please wait…");
  try {
    const result = action === "signup"
      ? await supabaseClient.auth.signUp({ email, password })
      : await supabaseClient.auth.signInWithPassword({ email, password });
    if (result.error) setAuthMessage(result.error.message, true);
    else if (action === "signup" && !result.data.session) setAuthMessage("Account created. Check your email to confirm, then sign in.");
    else setAuthMessage("Signed in. Loading your attendance records…");
  } catch (error) {
    setAuthMessage(`Could not connect: ${error.message}`, true);
  }
});

document.querySelector("#sign-out-button").addEventListener("click", async () => {
  const { error } = await supabaseClient.auth.signOut();
  if (error) showAppMessage(error.message);
});

window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  installPrompt = event;
});
installButton.addEventListener("click", async () => {
  if (!installPrompt) {
    alert("To install, use your browser menu and choose Install app or Add to Home Screen.");
    return;
  }
  await installPrompt.prompt();
  installPrompt = null;
});
window.addEventListener("appinstalled", () => {
  installButton.textContent = "App installed";
  installButton.disabled = true;
});

initializeApp().catch(error => setAuthMessage(`Could not connect: ${error.message}`, true));

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch(error => console.error("Offline shell could not start:", error));
  });
}

"use strict";

/* ===== 1. Постоянные значения ===== */

// Ключ, под которым данные лежат в localStorage
const STORAGE_KEY = "student-diary-data";

// Внутри данных хранится короткий код, а на экране показывается русский текст
const CONTROL_LABELS = { credit: "Зачёт", diffCredit: "Дифзачёт", exam: "Экзамен" };
const RESULT_LABELS = { none: "Не сдавал", passed: "Сдал", failed: "Не сдал" };
const CREDIT_RESULTS = { none: "Не сдавал", passed: "Зачёт", failed: "Незачёт" };
const GRADE_RESULTS = {
  none: "Не сдавал", satisfactory: "Удовлетворительно (3)",
  good: "Хорошо (4)", excellent: "Отлично (5)", failed: "Не сдал"
};

// Старое «сдал» остаётся сданным без выдуманной числовой оценки.
function subjectPassed(subject) {
  return ["passed", "satisfactory", "good", "excellent"].includes(subject.result);
}

function getResultLabels(subject) {
  if (subject.control === "credit") return CREDIT_RESULTS;
  return subject.result === "passed"
    ? { ...GRADE_RESULTS, passed: "Сдал (оценка не указана)" }
    : GRADE_RESULTS;
}
const WORK_TYPE_LABELS = { lab: "Лабораторная", rgr: "РГР", course: "Курсовая", other: "Другое" };
const WORK_STATUS_LABELS = {
  todo: "Не сделана",
  inProgress: "В работе",
  done: "Сделана, не сдана",
  rejected: "Пробовал сдать — не приняли",
  submitted: "Сдана",
};

// Цвет оформления по умолчанию и 10 готовых цветов на выбор
const DEFAULT_ACCENT = "#0f5c63";
const ACCENT_COLORS = [
  { name: "Красный", value: "#d32f2f" },
  { name: "Оранжевый", value: "#ef6c00" },
  { name: "Жёлтый", value: "#f9c80e" },
  { name: "Зелёный", value: "#2e7d32" },
  { name: "Бирюзовый", value: DEFAULT_ACCENT },
  { name: "Голубой", value: "#0288d1" },
  { name: "Синий", value: "#1e4fc2" },
  { name: "Фиолетовый", value: "#6a32b8" },
  { name: "Розовый", value: "#d81b7a" },
  { name: "Коричневый", value: "#6d4c41" },
];

// Поля профиля: код для хранения и подпись на экране
// Вариант короткий: длинный текст растянул бы строку под названием предмета
const VARIANT_MAX_LENGTH = 20;

const PROFILE_FIELDS = [
  { key: "fullName", label: "ФИО" },
  { key: "university", label: "Вуз" },
  { key: "faculty", label: "Факультет или институт" },
  { key: "direction", label: "Направление подготовки" },
  { key: "group", label: "Группа" },
  { key: "recordBook", label: "Номер зачётной книжки" },
];

/* ===== 2. Состояние приложения ===== */

let currentTab = "subjects"; // открытая вкладка
let closedBlockOpen = false; // развёрнут ли блок «Закрытые предметы»
let workFilter = { status: "all", type: "all" }; // выбранный фильтр работ
const expandedSubjects = new Set(); // id развёрнутых карточек предметов
let data = loadData(); // все данные пользователя

/* ===== 3. Сохранение и загрузка ===== */

function createEmptyData() {
  return {
    currentSemester: null,
    accentColor: DEFAULT_ACCENT,
    snow: false,
    avatarSeed: 0,
    profile: normalizeProfile({}),
    subjects: [],
  };
}

function createId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// Читает данные из localStorage. При любой проблеме возвращает пустые данные
function loadData() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === null) {
      return createEmptyData();
    }
    const parsed = JSON.parse(saved);
    if (isValidData(parsed)) {
      return normalizeData(parsed);
    }
    showStorageWarning("Сохранённые данные повреждены. Приложение запущено с пустыми данными.");
  } catch (error) {
    showStorageWarning("Не удалось прочитать данные. Приложение запущено с пустыми данными.");
  }
  return createEmptyData();
}

// Записывает данные в localStorage как текст в формате JSON
function saveData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (error) {
    showStorageWarning("Браузер не дал сохранить данные. После перезагрузки изменения пропадут.");
  }
}

function showStorageWarning(text) {
  const warning = document.getElementById("storage-warning");
  warning.textContent = text;
  warning.hidden = false;
}

function isObject(value) {
  return typeof value === "object" && value !== null;
}

// Минимальная проверка формы данных: это объект со списком предметов
function isValidData(value) {
  return isObject(value) && Array.isArray(value.subjects);
}

// Если значения нет в списке допустимых, берём значение по умолчанию
function pickAllowed(value, labels, fallback) {
  return Object.keys(labels).includes(value) ? value : fallback;
}

function toText(value) {
  return typeof value === "string" ? value : "";
}

// Вариант — любые буквы и цифры: «7», «3Б», «A2».
// Если написали «Вариант 7», оставляем только «7», иначе в карточке будет «Вариант Вариант 7»
function toVariant(value) {
  return toText(value).trim().replace(/^вариант\s*/i, "").slice(0, VARIANT_MAX_LENGTH);
}

// Возвращает целое число от 1 и больше либо null
function toSemester(value) {
  const number = Number(value);
  return value !== "" && value !== null && Number.isInteger(number) && number >= 1 ? number : null;
}

// Приводит данные к правильному виду, чтобы испорченное поле не сломало приложение.
// id выдаём заново: так они гарантированно не повторяются
function normalizeData(raw) {
  return {
    currentSemester: toSemester(raw.currentSemester),
    accentColor: toAccentColor(raw.accentColor),
    snow: raw.snow === true,
    // Номер узора аватара: целое число, в старых данных его нет — тогда 0
    avatarSeed: Number.isInteger(raw.avatarSeed) && raw.avatarSeed >= 0 ? raw.avatarSeed % 1000000 : 0,
    profile: normalizeProfile(isObject(raw.profile) ? raw.profile : {}),
    subjects: raw.subjects.filter(isObject).map(normalizeSubject),
  };
}

// Цвет должен иметь вид #rrggbb, иначе берём цвет по умолчанию.
// В старых файлах экспорта цвета и профиля нет: они тоже получат значения по умолчанию
function toAccentColor(value) {
  return /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : DEFAULT_ACCENT;
}

function normalizeProfile(raw) {
  const profile = {};
  for (const field of PROFILE_FIELDS) {
    profile[field.key] = toText(raw[field.key]);
  }
  return profile;
}

function normalizeSubject(raw) {
  const works = Array.isArray(raw.works) ? raw.works : [];
  return {
    id: createId(),
    name: toText(raw.name).trim() || "Без названия",
    teacher: toText(raw.teacher),
    // В старых данных варианта нет: тогда он просто пустой
    variant: toVariant(raw.variant),
    cardColor: parseHex(toText(raw.cardColor)) || "",
    semester: toSemester(raw.semester) || 1,
    control: pickAllowed(raw.control, CONTROL_LABELS, "credit"),
    result: pickAllowed(raw.result, { ...RESULT_LABELS, ...GRADE_RESULTS }, "none"),
    works: works.filter(isObject).map(normalizeWork),
  };
}

function normalizeWork(raw) {
  return {
    id: createId(),
    type: pickAllowed(raw.type, WORK_TYPE_LABELS, "other"),
    title: toText(raw.title).trim() || "Без названия",
    status: pickAllowed(raw.status, WORK_STATUS_LABELS, "todo"),
    note: toText(raw.note),
  };
}

/* ===== 4. К какой группе относится предмет ===== */

function isPastSemester(subject) {
  return data.currentSemester !== null && subject.semester < data.currentSemester;
}

// Долг: семестр уже прошёл, а итог не «сдал»
function isDebt(subject) {
  return isPastSemester(subject) && !subjectPassed(subject);
}

// Закрытый предмет: семестр прошёл, итог «сдал»
function isClosed(subject) {
  return isPastSemester(subject) && subjectPassed(subject);
}

// Всё остальное показывается во вкладке «Предметы»
function isActive(subject) {
  return !isPastSemester(subject);
}

// В учебном году 2 семестра: 1–2 семестр — 1 курс, 3–4 — 2 курс, 5–6 — 3 курс
function getCourse(semester) {
  return Math.ceil(semester / 2);
}

function formatSemester(semester) {
  return getCourse(semester) + " курс, " + semester + " семестр";
}

// Сколько работ предмета уже сдано
function countSubmitted(subject) {
  return subject.works.filter((work) => work.status === "submitted").length;
}

// Порядок типов в списке: сначала лабораторные, затем РГР, курсовые и остальные
const WORK_TYPE_ORDER = Object.keys(WORK_TYPE_LABELS);

// Сортирует работы для показа: по типу, затем по названию.
// numeric: true сравнивает числа как числа, поэтому «ЛР 2» идёт раньше «ЛР 10».
// Порядок в самих данных не меняется: slice() делает копию списка
function sortWorks(works) {
  return works.slice().sort((a, b) => {
    const byType = WORK_TYPE_ORDER.indexOf(a.type) - WORK_TYPE_ORDER.indexOf(b.type);
    return byType !== 0 ? byType : a.title.localeCompare(b.title, "ru", { numeric: true, sensitivity: "base" });
  });
}

// Название для сравнения: без лишних пробелов и без разницы в регистре
function simplifyTitle(title) {
  return title.trim().replace(/\s+/g, " ").toLowerCase();
}

// Есть ли у предмета другая работа того же типа с таким же названием
function hasDuplicateWork(subject, values, editedWork) {
  return subject.works.some(
    (work) =>
      work !== editedWork &&
      work.type === values.type &&
      simplifyTitle(work.title) === simplifyTitle(values.title)
  );
}

function getUnsubmittedWorks(subject) {
  return subject.works.filter((work) => work.status !== "submitted");
}

function matchesFilter(work) {
  const statusFits = workFilter.status === "all" || work.status === workFilter.status;
  const typeFits = workFilter.type === "all" || work.type === workFilter.type;
  return statusFits && typeFits;
}

/* ===== 5. Помощники для создания элементов DOM ===== */

// textContent вставляет текст как текст, поэтому чужой HTML из данных не выполнится
function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) {
    element.className = className;
  }
  if (text !== undefined) {
    element.textContent = text;
  }
  return element;
}

function createButton(text, className, onClick) {
  const button = createElement("button", "button " + className, text);
  button.type = "button";
  button.addEventListener("click", onClick);
  return button;
}

function createInput(name, type, value) {
  const input = createElement("input", "input");
  input.name = name;
  input.type = type;
  input.value = value;
  return input;
}

function createNumberInput(name, value) {
  const input = createInput(name, "number", value);
  input.min = "1";
  input.step = "1";
  input.inputMode = "numeric";
  return input;
}

// Создаёт выпадающий список из объекта вида { код: "Текст" }
function createSelect(name, labels, value) {
  const select = createElement("select", "input");
  select.name = name;
  for (const code of Object.keys(labels)) {
    select.append(new Option(labels[code], code));
  }
  select.value = value;
  return select;
}

function createField(labelText, control) {
  const field = createElement("label", "field", labelText);
  field.append(control);
  return field;
}

// Компактная строка формы: подпись слева, поле справа, как в «Контактах» iPhone.
// Так форма предмета целиком помещается на экран и не нужно её прокручивать
function createRowField(labelText, control) {
  if (control.tagName === "SELECT" && control.name === "status") {
    const display = createElement("span", "editor-status-text");
    const refresh = () => {
      display.textContent = control.selectedOptions[0].text;
      control.parentElement.classList.toggle("editor-status-long", control.value === "rejected");
    };
    const field = createElement("label", "field field-row editor-status");
    field.append(createElement("span", "field-label", labelText), control, display);
    control.addEventListener("change", refresh);
    refresh();
    return field;
  }
  const field = createElement("label", "field field-row");
  field.append(createElement("span", "field-label", labelText), control);
  return field;
}

// Поле семестра: рядом сразу видно, какой это курс.
// row = true — компактная строка для формы предмета
function createSemesterField(labelText, input, row) {
  const hint = createElement("span", "field-hint");
  const updateHint = () => {
    const semester = toSemester(input.value);
    hint.textContent = semester === null ? "" : "Это " + getCourse(semester) + " курс";
  };
  input.addEventListener("input", updateHint);
  updateHint();
  const field = row ? createRowField(labelText, input) : createField(labelText, input);
  field.append(hint);
  return field;
}

/* ===== 6. Окна: шторка снизу и окно-предупреждение ===== */

const modal = document.getElementById("modal");
const SVG_NS = "http://www.w3.org/2000/svg";

// Шрифт как в style.css: нужен, чтобы измерить ширину текста
const FONT_FAMILY = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

// Значки из линий. Рисуются цветом текста, поэтому перекрашиваются сами
const ICON_PATHS = {
  plus: "M12 5v14M5 12h14",
  chevron: "M9 6l6 6-6 6",
  check: "M5 12.5l4.5 4.5L19 7",
};

function createIcon(name) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("icon");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", ICON_PATHS[name]);
  svg.append(path);
  return svg;
}

// Группа строк со скруглёнными углами, как в настройках iPhone
function createGroup(...children) {
  const group = createElement("div", "group");
  group.append(...children);
  return group;
}

// Подпись над группой мелкими заглавными буквами
function createSectionHeader(text) {
  return createElement("h3", "section-header", text);
}

// Пояснение под группой
function createFootnote(text) {
  return createElement("p", "footnote", text);
}

// Строка-кнопка во всю ширину группы: «Добавить работу», «Экспорт в файл»
function createRowButton(text, onClick, className, icon) {
  const button = createButton(text, "row-button " + (className || ""), onClick);
  if (icon) {
    button.prepend(createIcon(icon));
  }
  return button;
}

function createFormError() {
  const error = createElement("p", "form-error");
  error.setAttribute("role", "alert");
  return error;
}

// Форма в шторке. Кнопка «Сохранить» стоит в шапке шторки, вне формы,
// и связана с ней через атрибут form="sheet-form"
function createSheetForm(onSubmit) {
  const form = createElement("form", "form");
  form.id = "sheet-form";
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    onSubmit();
  });
  return form;
}

// Шапка шторки: слева «Отмена», в центре заголовок, справа «Сохранить» или «Готово»
function createSheetHeader(title, submitLabel) {
  const header = createElement("div", "sheet-header");
  const heading = createElement("h2", "modal-title", title);
  if (submitLabel) {
    const submit = createElement("button", "button text-button text-button-bold", submitLabel);
    submit.type = "submit";
    submit.setAttribute("form", "sheet-form");
    header.append(createButton("Отмена", "text-button", closeModal), heading, submit);
  } else {
    header.append(createElement("span"), heading, createButton("Готово", "text-button text-button-bold", closeModal));
  }
  return header;
}

// Показывает окно. variant — «modal-sheet» (шторка) или «modal-alert» (предупреждение)
function showModal(variant, ...children) {
  // Если окно как раз закрывается с анимацией, отменяем закрытие и показываем новое содержимое
  cancelClosing(modal);
  modal.className = "modal " + variant;
  modal.replaceChildren(...children);
  if (!modal.open) {
    modal.showModal();
  }
  modal.scrollTop = 0;
}

// Пользователь попросил меньше движения в настройках телефона — тогда закрываем без анимации
const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)");

// Закрывает окно не сразу: сначала CSS проигрывает анимацию ухода (класс is-closing),
// и только потом окно закрывается по-настоящему
function closeWithAnimation(dialog, duration) {
  if (!dialog.open || dialog.closeTimer) {
    return;
  }
  if (REDUCED_MOTION.matches) {
    dialog.close();
    return;
  }
  dialog.classList.add("is-closing");
  dialog.closeTimer = setTimeout(() => {
    dialog.closeTimer = null;
    dialog.classList.remove("is-closing");
    dialog.close();
  }, duration);
}

function cancelClosing(dialog) {
  if (dialog.closeTimer) {
    clearTimeout(dialog.closeTimer);
    dialog.closeTimer = null;
    dialog.classList.remove("is-closing");
  }
}

// Шторка снизу. submitLabel нужен для форм; без него в шапке будет «Готово»
function openSheet(title, submitLabel, ...children) {
  const body = createElement("div", "sheet-body");
  body.append(...children);
  showModal("modal-sheet", createElement("div", "sheet-grabber"), createSheetHeader(title, submitLabel), body);
}

function closeModal() {
  closeWithAnimation(modal, 220);
}

// Клавиша Escape тоже закрывает окно с анимацией, а не мгновенно
modal.addEventListener("cancel", (event) => {
  event.preventDefault();
  closeModal();
});

// Нажатие на затемнённый фон мимо шторки закрывает её. Окно-предупреждение так не закрывается
modal.addEventListener("click", (event) => {
  const box = modal.getBoundingClientRect();
  const outside =
    event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
  if (event.target === modal && outside && modal.classList.contains("modal-sheet")) {
    closeModal();
  }
});

/* ===== Своё меню выбора вместо системного ===== */
// Системное меню выпадающего списка рисует телефон, и на Android оно белое.
// Поэтому нажатие на список открывает наше меню в стиле приложения.
// Сам <select> остаётся: он хранит значение, и формы читают его как раньше
const picker = document.getElementById("picker");
let pickerSelect = null;

// Список не ловит нажатия (pointer-events: none в style.css),
// поэтому нажатие получает его родитель: строка формы или «таблетка» статуса
document.addEventListener("click", (event) => {
  const host = event.target.closest(".field, .status");
  const select = host && host.querySelector(":scope > select");
  if (select) {
    event.preventDefault();
    openPicker(select, host);
  }
});

// С клавиатуры меню открывается пробелом, Enter или Alt + стрелка вниз
document.addEventListener("keydown", (event) => {
  const select = event.target;
  if (select.tagName !== "SELECT") {
    return;
  }
  if (event.key === " " || event.key === "Enter" || (event.altKey && event.key === "ArrowDown")) {
    event.preventDefault();
    openPicker(select, select.parentElement);
  }
});

function openPicker(select, anchor) {
  // Прошлое меню ещё доигрывает анимацию закрытия: закрываем его сразу
  if (picker.closeTimer) {
    cancelClosing(picker);
    picker.close();
  }
  pickerSelect = select;
  const menu = createElement("div", "picker-menu");
  menu.setAttribute("role", "menu");
  for (const option of select.options) {
    menu.append(createPickerOption(select, option));
  }
  picker.replaceChildren(menu);
  picker.showModal();
  placePicker(anchor.getBoundingClientRect());
  // Фокус на выбранный пункт: с клавиатуры можно сразу листать стрелками
  const current = menu.querySelector('[aria-checked="true"]');
  if (current) {
    current.focus({ preventScroll: true });
  }
}

function createPickerOption(select, option) {
  const item = createElement("button", "picker-option");
  item.type = "button";
  item.setAttribute("role", "menuitemradio");
  const isCurrent = option.value === select.value;
  item.setAttribute("aria-checked", String(isCurrent));
  // Галочка слева у выбранного пункта, как в меню iPhone
  const mark = createIcon("check");
  mark.classList.add("picker-check");
  item.append(mark, createElement("span", "picker-text", option.text));
  item.addEventListener("click", () => choosePickerOption(select, option.value));
  return item;
}

function choosePickerOption(select, value) {
  closePicker();
  if (select.value !== value) {
    select.value = value;
    // Сообщаем об изменении так же, как это делает обычный список
    select.dispatchEvent(new Event("change", { bubbles: true }));
  }
}

// Меню появляется под списком, а если внизу не хватает места — над ним.
// По горизонтали оно выровнено по правому краю списка и не вылезает за экран
function placePicker(anchorBox) {
  const margin = 8;
  // offsetWidth, а не getBoundingClientRect: в первый кадр анимации меню уменьшено,
  // и размер с учётом анимации оказался бы меньше настоящего
  const box = { width: picker.offsetWidth, height: picker.offsetHeight };
  let left = Math.min(anchorBox.right - box.width, window.innerWidth - box.width - margin);
  left = Math.max(margin, left);
  // Нижняя граница — панель вкладок: меню не должно её закрывать.
  // Когда открыта шторка, панель и так под ней, и граница — низ экрана
  const tabs = document.querySelector(".tabs");
  const bottom = modal.open ? window.innerHeight : Math.min(window.innerHeight, tabs.getBoundingClientRect().top);
  let top = anchorBox.bottom + 6;
  if (top + box.height > bottom - margin) {
    top = anchorBox.top - box.height - 6;
  }
  // В любом случае меню остаётся целиком на экране
  top = Math.max(margin, Math.min(top, window.innerHeight - box.height - margin));
  picker.style.left = left + "px";
  picker.style.top = top + "px";
  // Анимация «раскрытия» идёт от той стороны, где список
  picker.classList.toggle("picker-above", top < anchorBox.top);
}

function closePicker() {
  closeWithAnimation(picker, 140);
}

picker.addEventListener("cancel", (event) => {
  event.preventDefault();
  closePicker();
});

// После закрытия возвращаем фокус на список, если он ещё на экране
picker.addEventListener("close", () => {
  if (pickerSelect && pickerSelect.isConnected) {
    pickerSelect.focus({ preventScroll: true });
  }
  pickerSelect = null;
});

// Нажатие мимо меню закрывает его
picker.addEventListener("click", (event) => {
  if (event.target === picker) {
    closePicker();
  }
});

// Стрелки вверх и вниз переходят между пунктами меню
picker.addEventListener("keydown", (event) => {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") {
    return;
  }
  event.preventDefault();
  const items = [...picker.querySelectorAll(".picker-option")];
  const index = items.indexOf(document.activeElement);
  const step = event.key === "ArrowDown" ? 1 : -1;
  items[(index + step + items.length) % items.length].focus();
});

// При повороте экрана меню оказалось бы не на месте, поэтому закрываем его
window.addEventListener("resize", closePicker);

// Окно-предупреждение по центру, как системное на iPhone
function openAlert(title, text, buttons) {
  const body = createElement("div", "alert-body");
  body.append(createElement("h2", "alert-title", title), createElement("p", "alert-text", text));
  const row = createElement("div", "alert-buttons");
  row.append(...buttons);
  showModal("modal-alert", body, row);
}

// Собственное окно подтверждения вместо стандартного confirm()
function openConfirm(title, text, confirmLabel, onConfirm) {
  openAlert(title, text, [
    createButton("Отмена", "alert-button", closeModal),
    createButton(confirmLabel, "alert-button alert-danger", () => {
      closeModal();
      onConfirm();
    }),
  ]);
}

function openInfo(title, text) {
  openAlert(title, text, [createButton("Понятно", "alert-button alert-bold", closeModal)]);
}

/* ===== 7. Форма предмета и долга ===== */

function getDefaultSemester(forDebt) {
  if (forDebt) {
    return data.currentSemester - 1;
  }
  return data.currentSemester === null ? 1 : data.currentSemester;
}

function createBlankSubject(forDebt) {
  return {
    name: "",
    teacher: "",
    variant: "",
    semester: getDefaultSemester(forDebt),
    control: "credit",
    result: "none",
  };
}

function canAddDebt() {
  return data.currentSemester !== null && data.currentSemester > 1;
}

function openNewSubjectForm() {
  openSubjectForm(null, false);
}

function openNewDebtForm() {
  if (canAddDebt()) {
    openSubjectForm(null, true);
    return;
  }
  openInfo(
    "Долг пока нельзя добавить",
    "Долг — это предмет прошлого семестра. Укажи в настройках текущий семестр больше 1."
  );
}

// subject = null означает, что создаётся новый предмет
function openSubjectForm(subject, forDebt) {
  const values = subject || createBlankSubject(forDebt);
  const error = createFormError();
  const form = createSheetForm(() => submitSubjectForm(form, error, subject, forDebt));

  const nameInput = createInput("name", "text", values.name);
  nameInput.required = true;
  const semesterInput = createNumberInput("semester", values.semester);
  semesterInput.required = true;
  // Обычное текстовое поле: в варианте бывают и буквы, и цифры
  const variantInput = createInput("variant", "text", values.variant);
  variantInput.maxLength = VARIANT_MAX_LENGTH;
  variantInput.placeholder = "Например, 7 или 3Б";
  // Клавиатура не включает заглавные буквы сама: вариант пишется так, как его ввели
  variantInput.autocapitalize = "off";

  form.append(
    createGroup(
      createRowField("Название", nameInput),
      createRowField("Преподаватель", createInput("teacher", "text", values.teacher)),
      createRowField("Вариант", variantInput)
    ),
    createGroup(
      createSemesterField("Семестр", semesterInput, true),
      createRowField("Контроль", createSelect("control", CONTROL_LABELS, values.control))
    ),
    createCardPalette(values.cardColor || ""),
    error
  );
  // Удаление — внизу формы, как в приложениях iPhone
  if (subject) {
    form.append(createGroup(createRowButton("Удалить предмет", () => confirmDeleteSubject(subject), "row-danger")));
  }

  openSheet(getSubjectFormTitle(subject, forDebt), "Сохранить", form);
  initColorSection();
}

function getSubjectFormTitle(subject, forDebt) {
  if (subject) {
    return "Изменить предмет";
  }
  return forDebt ? "Новый долг" : "Новый предмет";
}

// Возвращает текст ошибки либо пустую строку, если всё правильно
function validateSubject(values, mustBePast) {
  if (values.name === "") {
    return "Укажи название предмета.";
  }
  if (values.semester === null) {
    return "Номер семестра должен быть целым числом от 1.";
  }
  if (mustBePast && values.semester >= data.currentSemester) {
    return "Семестр долга должен быть меньше текущего (" + data.currentSemester + ").";
  }
  return "";
}

function submitSubjectForm(form, error, subject, forDebt) {
  const fields = new FormData(form);
  const values = {
    name: fields.get("name").trim(),
    teacher: fields.get("teacher").trim(),
    variant: toVariant(fields.get("variant")),
    semester: toSemester(fields.get("semester")),
    control: fields.get("control"),
    cardColor: fields.get("cardColor"),
    result: subject ? subject.result : "none",
  };

  error.textContent = validateSubject(values, forDebt && subject === null);
  if (error.textContent !== "") {
    return;
  }

  if (subject) {
    if (values.control === "credit" && subjectPassed(subject)) values.result = "passed";
    Object.assign(subject, values);
  } else {
    // Новую карточку сразу разворачиваем, чтобы можно было добавить работы
    const id = createId();
    expandedSubjects.add(id);
    data.subjects.push({ id: id, ...values, works: [] });
  }
  updateAndClose();
}

function confirmDeleteSubject(subject) {
  openConfirm(
    "Удалить предмет?",
    "«" + subject.name + "» будет удалён вместе со всеми работами.",
    "Удалить",
    () => {
      data.subjects = data.subjects.filter((item) => item !== subject);
      updateData();
    }
  );
}

/* ===== 8. Форма работы ===== */

// work = null означает, что создаётся новая работа
function openWorkForm(subject, work) {
  const values = work || { type: "lab", title: "", status: "todo", note: "" };
  const error = createFormError();
  const form = createSheetForm(() => submitWorkForm(form, error, subject, work));

  const titleInput = createInput("title", "text", values.title);
  titleInput.required = true;
  titleInput.placeholder = "Номер или название";
  const noteInput = createElement("textarea", "input");
  noteInput.name = "note";
  noteInput.value = values.note;
  noteInput.placeholder = "Необязательно";

  form.append(
    createGroup(
      createRowField("Тип", createSelect("type", WORK_TYPE_LABELS, values.type)),
      createRowField("Название", titleInput),
      createRowField("Статус", createSelect("status", WORK_STATUS_LABELS, values.status))
    ),
    createGroup(createField("Заметка", noteInput)),
    error
  );
  if (work) {
    form.append(createGroup(createRowButton("Удалить работу", () => confirmDeleteWork(subject, work), "row-danger")));
  }

  openSheet(work ? "Изменить работу" : "Новая работа", "Сохранить", form);
}

function submitWorkForm(form, error, subject, work) {
  const fields = new FormData(form);
  const values = {
    type: fields.get("type"),
    title: fields.get("title").trim(),
    status: fields.get("status"),
    note: fields.get("note").trim(),
  };

  if (values.title === "") {
    error.textContent = "Укажи название или номер работы.";
    return;
  }
  if (hasDuplicateWork(subject, values, work)) {
    error.textContent = "Такая работа уже есть: «" + values.title + "» (" + WORK_TYPE_LABELS[values.type] + ").";
    return;
  }

  const wasComplete = isSubjectComplete(subject);
  const becameSubmitted = values.status === "submitted" && (!work || work.status !== "submitted");
  if (work) {
    Object.assign(work, values);
  } else {
    subject.works.push({ id: createId(), ...values });
  }
  updateAndClose();
  // Работу сдали через форму: конфетти летят из карточки предмета
  if (becameSubmitted) {
    const toggle = document.getElementById("toggle-" + subject.id);
    if (toggle) {
      const box = toggle.getBoundingClientRect();
      launchConfetti(box.left + box.width / 2, box.top + box.height / 2, 28);
    }
    celebrateIfComplete(subject, wasComplete);
  }
}

function confirmDeleteWork(subject, work) {
  openConfirm("Удалить работу?", "«" + work.title + "» будет удалена.", "Удалить", () => {
    subject.works = subject.works.filter((item) => item !== work);
    updateData();
  });
}

// Смена статуса прямо в строке работы
function changeWorkStatus(subject, work, status) {
  // Место «таблетки» запоминаем до перерисовки: оттуда полетят конфетти
  const pill = document.getElementById("status-" + work.id).closest(".status");
  const origin = pill.getBoundingClientRect();
  const wasComplete = isSubjectComplete(subject);
  const becameSubmitted = work.status !== "submitted" && status === "submitted";

  work.status = status;
  updateData();
  // После перерисовки возвращаем фокус на тот же список, если он остался на экране
  const select = document.getElementById("status-" + work.id);
  if (select) {
    select.focus({ preventScroll: true });
  }
  if (becameSubmitted) {
    launchConfetti(origin.left + origin.width / 2, origin.top + origin.height / 2, 28);
    celebrateIfComplete(subject, wasComplete);
  }
}

/* ===== Праздник за сданную работу ===== */

// Все работы предмета сданы
function isSubjectComplete(subject) {
  return subject.works.length > 0 && countSubmitted(subject) === subject.works.length;
}

// Оттенки цвета оформления для конфетти: сам цвет, светлее, темнее и белый
function getConfettiColors() {
  const color = data.accentColor;
  return [color, color, mixColors(color, "#ffffff", 0.35), mixColors(color, "#ffffff", 0.65), mixColors(color, "#000000", 0.2), "#ffffff"];
}

// Конфетти вылетают из точки (x, y), летят вверх и в стороны и падают.
// Траектория считается по формуле броска: y = скорость · t + g · t² / 2
function launchConfetti(x, y, count) {
  if (REDUCED_MOTION.matches) {
    return;
  }
  const layer = createElement("div", "confetti-layer");
  document.body.append(layer);
  const colors = getConfettiColors();
  const gravity = 1400; // пикселей в секунду за секунду
  let finished = 0;

  for (let i = 0; i < count; i++) {
    const piece = createElement("span", "confetti-piece");
    piece.style.background = colors[i % colors.length];
    piece.style.left = x + "px";
    piece.style.top = y + "px";
    if (Math.random() < 0.4) {
      piece.classList.add("confetti-round");
    }
    layer.append(piece);

    const angle = (-90 + (Math.random() - 0.5) * 130) * (Math.PI / 180);
    const speed = 260 + Math.random() * 380;
    const vx = Math.cos(angle) * speed;
    const vy = Math.sin(angle) * speed;
    const spin = (Math.random() - 0.5) * 1440;
    const time = 1 + Math.random() * 0.5;

    const frames = [];
    for (let step = 0; step <= 10; step++) {
      const t = (time * step) / 10;
      frames.push({
        transform: "translate(" + vx * t + "px, " + (vy * t + (gravity * t * t) / 2) + "px) rotate(" + spin * (step / 10) + "deg)",
        opacity: step < 7 ? 1 : 1 - (step - 7) / 3,
      });
    }
    piece.animate(frames, { duration: time * 1000, easing: "linear", fill: "forwards" }).onfinish = () => {
      finished++;
      if (finished === count) {
        layer.remove();
      }
    };
  }
}

// Сданы все работы предмета: большая галочка поверх карточки и много конфетти
function celebrateIfComplete(subject, wasComplete) {
  if (wasComplete || !isSubjectComplete(subject)) {
    return;
  }
  const toggle = document.getElementById("toggle-" + subject.id);
  if (!toggle) {
    return;
  }
  const card = toggle.closest(".card");
  const box = card.getBoundingClientRect();
  launchConfetti(box.left + box.width / 2, box.top + Math.min(box.height / 2, 120), 70);
  if (REDUCED_MOTION.matches) {
    return;
  }
  const overlay = createElement("div", "card-celebrate");
  const check = createSvgElement("svg", { viewBox: "0 0 100 100", "aria-hidden": "true" });
  check.append(
    createSvgElement("circle", { cx: 50, cy: 50, r: 44, class: "celebrate-circle", pathLength: 100 }),
    createSvgElement("path", { d: "M30 52l14 14 27-31", class: "celebrate-check", pathLength: 100 })
  );
  overlay.append(check);
  card.append(overlay);
  setTimeout(() => overlay.remove(), 1600);
}

/* ===== 9. Экспорт и импорт ===== */

// Имя файла с датой, например student-diary-2026-11-05.json
function getExportFileName() {
  return "student-diary-" + new Date().toISOString().slice(0, 10) + ".json";
}

// Экспорт: превращаем данные в текст JSON и отдаём браузеру как файл
function exportData() {
  const text = JSON.stringify(data, null, 2);
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = createElement("a");
  link.href = url;
  link.download = getExportFileName();
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

// Импорт: читаем файл и проверяем его. Текущие данные пока не трогаем
async function importFile(file, error) {
  let parsed;
  try {
    parsed = JSON.parse(await file.text());
  } catch (readError) {
    error.textContent = "Не удалось прочитать файл. Нужен JSON-файл, полученный через экспорт.";
    return;
  }
  if (!isValidData(parsed)) {
    error.textContent = "В файле нет данных дневника. Текущие данные не изменились.";
    return;
  }
  confirmImport(parsed);
}

function confirmImport(parsed) {
  openConfirm(
    "Заменить данные?",
    "Импорт заменит все текущие данные. Предметов в файле: " + parsed.subjects.length + ".",
    "Заменить",
    () => {
      data = normalizeData(parsed);
      updateData();
    }
  );
}

function createImportControls(error) {
  const input = createElement("input");
  input.type = "file";
  input.accept = ".json,application/json";
  input.hidden = true;
  input.addEventListener("change", () => {
    if (input.files.length > 0) {
      importFile(input.files[0], error);
    }
    input.value = ""; // иначе повторный выбор того же файла не сработает
  });
  return [input, createRowButton("Импорт из файла", () => input.click())];
}

function createBackupSection() {
  const block = createElement("div", "settings-block");
  const error = createFormError();
  const [input, importButton] = createImportControls(error);
  block.append(
    createSectionHeader("Резервная копия"),
    createGroup(createRowButton("Экспорт в файл", exportData), importButton),
    input,
    error,
    createFootnote("Данные хранятся только в этом браузере. Файл защитит их от потери и поможет перенести на другое устройство.")
  );
  return block;
}

/* ===== 10. Цвет оформления ===== */

function hexToRgb(hex) {
  return [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
}

function rgbToHex(rgb) {
  return "#" + rgb.map((part) => Math.round(part).toString(16).padStart(2, "0")).join("");
}

// Смешивает два цвета. share — доля второго цвета от 0 до 1
function mixColors(first, second, share) {
  const target = hexToRgb(second);
  return rgbToHex(hexToRgb(first).map((part, i) => part + (target[i] - part) * share));
}

// Яркость цвета по формуле из стандарта доступности WCAG
function getLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((part) => {
    const channel = part / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// Контраст двух цветов: чем больше число, тем легче читать текст
function getContrast(first, second) {
  const a = getLuminance(first);
  const b = getLuminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

// Какой текст читается на этом фоне: белый или чёрный. Один из них подходит для любого цвета
function getTextColorOn(background) {
  return getContrast(background, "#ffffff") >= getContrast(background, "#000000") ? "#ffffff" : "#000000";
}

// Цвет групп в тёмной теме: по нему проверяется контраст подписей
const SURFACE_COLOR = "#2c2c2e";

// Меняет цвет, пока контраст с фоном не станет не меньше нужного:
// на тёмном фоне осветляет, на светлом — затемняет.
// Без этого тёмно-синий или чёрный цвет сделал бы подписи невидимыми
function getReadableColor(color, background, minContrast) {
  const target = getLuminance(background) < 0.2 ? "#ffffff" : "#000000";
  let result = color;
  for (let share = 0.05; share <= 1 && getContrast(result, background) < minContrast; share += 0.05) {
    result = mixColors(color, target, share);
  }
  return result;
}

// Передаёт выбранный цвет в переменные CSS: весь интерфейс перекрашивается сам
function applyTheme() {
  const color = data.accentColor;
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty("--accent", color);
  rootStyle.setProperty("--on-accent", getTextColorOn(color));
  // Подписи и значки цвета оформления: читаются на тёмных группах при любом цвете
  rootStyle.setProperty("--accent-text", getReadableColor(color, SURFACE_COLOR, 4.5));
  // Кольцу прогресса хватает контраста 3:1, поэтому оно ближе к выбранному цвету
  rootStyle.setProperty("--accent-bar", getReadableColor(color, SURFACE_COLOR, 3));
  // Шары на фоне: оттенок выбранного цвета, но с одинаковой яркостью для любого цвета.
  // Иначе тёмно-синие шары были бы не видны, а жёлтые — слишком яркими
  const { h, s } = hexToHsl(color);
  const saturation = Math.min(s, 70);
  rootStyle.setProperty("--orb-light", hslToHex(h, saturation, 30));
  rootStyle.setProperty("--orb-dark", hslToHex(h, saturation, 9));
  rootStyle.setProperty("--orb-rim", hslToHex(h, Math.min(s, 60), 72));
}

// Переводит цвет из #rrggbb в оттенок, насыщенность и светлоту (HSL)
function hexToHsl(hex) {
  const [r, g, b] = hexToRgb(hex).map((part) => part / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const light = (max + min) / 2;
  if (delta === 0) {
    return { h: 0, s: 0, l: Math.round(light * 100) };
  }
  const saturation = delta / (1 - Math.abs(2 * light - 1));
  let hue = (r - g) / delta + 4;
  if (max === r) {
    hue = ((g - b) / delta + 6) % 6;
  } else if (max === g) {
    hue = (b - r) / delta + 2;
  }
  return { h: Math.round(hue * 60) % 360, s: Math.round(saturation * 100), l: Math.round(light * 100) };
}

// Обратный перевод: из HSL в #rrggbb
function hslToHex(h, s, l) {
  const saturation = s / 100;
  const light = l / 100;
  const amount = saturation * Math.min(light, 1 - light);
  const channel = (n) => {
    const k = (n + h / 30) % 12;
    return 255 * (light - amount * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return rgbToHex([channel(0), channel(8), channel(4)]);
}

function isPresetColor(color) {
  return ACCENT_COLORS.some((preset) => preset.value === color);
}

// Отмечает выбранный кружок и показывает текущий цвет в строке «Свой цвет»
// В форме предмета цвет хранится в черновике до нажатия «Сохранить».
function paletteColor() {
  const draft = modal.querySelector('[name="cardColor"]');
  return draft ? draft.value : data.accentColor;
}

function showSelectedColor() {
  const color = paletteColor();
  const sample = modal.querySelector(".card-sample");
  if (sample) {
    sample.style.backgroundColor = color;
    sample.classList.toggle("default-sample", !color);
  }
  for (const swatch of document.querySelectorAll(".swatch")) {
    swatch.setAttribute("aria-pressed", String(swatch.dataset.color === color));
  }
  const dot = document.querySelector(".custom-dot");
  if (dot) {
    dot.classList.toggle("custom-dot-active", !!color && !isPresetColor(color));
    dot.style.setProperty("--dot-color", color);
    dot.style.color = getTextColorOn(color || data.accentColor);
    document.getElementById("preview-dot").style.background = color || data.accentColor;
  }
}

function setPaletteColor(color) {
  const draft = modal.querySelector('[name="cardColor"]');
  if (draft) {
    draft.value = color;
  } else {
    data.accentColor = color;
    applyTheme();
    saveData();
  }
  showSelectedColor();
}

// Цветные полоски ползунков зависят от остальных двух значений
function updateSliderTracks(h, s, l) {
  const saturation = document.getElementById("slider-s");
  const light = document.getElementById("slider-l");
  saturation.style.setProperty("--track", "linear-gradient(to right, hsl(" + h + ", 0%, " + l + "%), hsl(" + h + ", 100%, " + l + "%))");
  light.style.setProperty("--track", "linear-gradient(to right, #000000, hsl(" + h + ", " + s + "%, 50%), #ffffff)");
}

// Ставит ползунки в положение, соответствующее текущему цвету
function syncSliders() {
  const { h, s, l } = hexToHsl(paletteColor() || data.accentColor);
  document.getElementById("slider-h").value = h;
  document.getElementById("slider-s").value = s;
  document.getElementById("slider-l").value = l;
  updateSliderTracks(h, s, l);
}

function syncHexInput() {
  const input = document.getElementById("hex-input");
  input.value = (paletteColor() || data.accentColor).toUpperCase();
  input.removeAttribute("aria-invalid");
}

function applySliders() {
  const h = Number(document.getElementById("slider-h").value);
  const s = Number(document.getElementById("slider-s").value);
  const l = Number(document.getElementById("slider-l").value);
  updateSliderTracks(h, s, l);
  setPaletteColor(hslToHex(h, s, l));
  syncHexInput();
}

// Принимает код с решёткой и без неё. Если код неполный, возвращает null
function parseHex(text) {
  const value = text.trim().replace(/^#/, "");
  return /^[0-9a-f]{6}$/i.test(value) ? "#" + value.toLowerCase() : null;
}

function applyHexInput(input) {
  const color = parseHex(input.value);
  if (color === null) {
    input.setAttribute("aria-invalid", "true");
    return;
  }
  input.removeAttribute("aria-invalid");
  setPaletteColor(color);
  syncSliders();
}

function createSwatch(color) {
  const swatch = createElement("button", "swatch");
  swatch.type = "button";
  swatch.dataset.color = color.value;
  swatch.style.background = color.value;
  swatch.style.color = getTextColorOn(color.value);
  swatch.title = color.name;
  swatch.setAttribute("aria-label", color.name);
  swatch.addEventListener("click", () => {
    setPaletteColor(color.value);
    syncSliders();
    syncHexInput();
  });
  return swatch;
}

function createSlider(id, label, max) {
  const slider = createElement("input", "slider");
  slider.type = "range";
  slider.id = id;
  slider.min = "0";
  slider.max = String(max);
  slider.addEventListener("input", applySliders);
  return createField(label, slider);
}

// Кружок с текущим цветом и поле для кода цвета
function createHexRow() {
  const input = createInput("hexColor", "text", "");
  input.id = "hex-input";
  input.maxLength = 7;
  input.spellcheck = false;
  input.autocomplete = "off";
  input.addEventListener("input", () => applyHexInput(input));
  // Неполный код при выходе из поля заменяем на текущий цвет
  input.addEventListener("blur", syncHexInput);

  const preview = createElement("span", "preview-dot");
  preview.id = "preview-dot";
  const row = createElement("div", "hex-row");
  row.append(preview, createField("Код цвета", input));
  return row;
}

function createCustomPanel(color) {
  const panel = createElement("div", "custom-panel");
  panel.id = "custom-panel";
  panel.hidden = !color || isPresetColor(color);
  panel.append(
    createHexRow(),
    createSlider("slider-h", "Оттенок", 360),
    createSlider("slider-s", "Насыщенность", 100),
    createSlider("slider-l", "Светлота", 100)
  );
  return panel;
}

// Строка «Свой цвет»: открывает и закрывает панель с ползунками
function createCustomToggle(panel) {
  const toggle = createElement("button", "custom-toggle");
  toggle.type = "button";
  toggle.setAttribute("aria-expanded", String(!panel.hidden));
  toggle.setAttribute("aria-controls", panel.id);
  const chevron = createElement("span", "card-chevron");
  chevron.append(createIcon("chevron"));
  toggle.append(createElement("span", "custom-dot"), createElement("span", "custom-label", "Свой цвет"), chevron);
  toggle.addEventListener("click", () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute("aria-expanded", String(!panel.hidden));
  });
  return toggle;
}

function createPalette(color) {
  const swatches = createElement("div", "swatches");
  swatches.append(...ACCENT_COLORS.map(createSwatch));
  const panel = createCustomPanel(color);
  return createGroup(swatches, createCustomToggle(panel), panel);
}

function createCardPalette(color) {
  const details = createElement("details", "card-palette");
  const title = createElement("summary", "custom-toggle");
  title.append(createElement("span", "custom-label", "Цвет карточки"),
    createElement("span", "card-sample"), createIcon("chevron"));
  const palette = createPalette(color);
  palette.append(createRowButton("Без оттенка", () => {
    setPaletteColor("");
    initColorSection();
  }));
  details.append(title, createInput("cardColor", "hidden", color), palette);
  return details;
}

function createColorSection() {
  const block = createElement("div", "settings-block");
  const palette = createPalette(data.accentColor);
  const toggle = createElement("button", "custom-toggle snow-toggle", "Снегопад");
  toggle.type = "button";
  toggle.setAttribute("role", "switch");
  toggle.setAttribute("aria-checked", String(data.snow));
  toggle.addEventListener("click", () => {
    data.snow = !data.snow;
    toggle.setAttribute("aria-checked", String(data.snow));
    updateSnow();
    saveData();
  });
  palette.append(toggle);
  block.append(
    createSectionHeader("Цвет оформления"),
    palette,
    createFootnote("Фон и кнопки перекрашиваются сразу.")
  );
  return block;
}

// Снежинки создаются один раз и двигаются средствами CSS.
function updateSnow() {
  const layer = document.getElementById("snow");
  if (!data.snow || REDUCED_MOTION.matches) {
    layer.replaceChildren();
    return;
  }
  if (layer.childElementCount) return;
  for (let i = 0; i < 48; i++) {
    const flake = createElement("span", "snowflake");
    flake.style.left = Math.random() * 100 + "%";
    flake.style.width = 2 + Math.random() * 2 + "px";
    flake.style.opacity = 0.3 + Math.random() * 0.5;
    flake.style.animationDuration = 16 + Math.random() * 16 + "s";
    flake.style.animationDelay = -Math.random() * 32 + "s";
    layer.append(flake);
  }
}

REDUCED_MOTION.addEventListener("change", updateSnow);

// Заполняет панель цвета: это можно сделать, только когда она уже на странице
function initColorSection() {
  showSelectedColor();
  syncSliders();
  syncHexInput();
}

/* ===== 11. Настройки ===== */

// Семестр сохраняется сразу при вводе, как в настройках iPhone
function saveSemester(input, error) {
  const semester = toSemester(input.value);
  if (input.validity.badInput || (input.value !== "" && semester === null)) {
    error.textContent = "Семестр должен быть целым числом от 1.";
    return;
  }
  error.textContent = "";
  data.currentSemester = semester;
  updateData();
}

function openSettings() {
  const error = createFormError();
  const input = createNumberInput("currentSemester", data.currentSemester === null ? "" : data.currentSemester);
  input.addEventListener("input", () => saveSemester(input, error));

  const study = createElement("div", "settings-block");
  study.append(createSectionHeader("Учёба"), createGroup(createSemesterField("Текущий семестр", input)), error);

  openSheet("Настройки", null, study, createColorSection(), createBackupSection());
  initColorSection();
}

/* ===== 12. Вывод на экран ===== */

// После любого изменения: сохранить данные и перерисовать экран
function updateData() {
  saveData();
  render();
}

function updateAndClose() {
  closeModal();
  updateData();
}

function createSubjectMeta(subject) {
  const parts = [formatSemester(subject.semester)];
  if (subject.variant !== "") {
    parts.unshift("Вариант " + subject.variant);
  }
  if (subject.teacher !== "") {
    parts.unshift(subject.teacher);
  }
  return createElement("span", "card-meta", parts.join(" · "));
}

/* ===== Кольца прогресса и «докручивающиеся» числа ===== */

// Экран перерисовывается после каждого изменения, и кольца создаются заново.
// Чтобы кольцо не начинало каждый раз с нуля, запоминаем, сколько оно показывало.
// Ключ — например «ring-<id предмета>», значение — прошлый процент или число
const lastShown = new Map();

function getPercent(done, total) {
  return total === 0 ? 0 : Math.round((done / total) * 100);
}

// Кольцо как в Apple Watch: серая дорожка и цветная дуга поверх.
// pathLength = 100 — длина окружности считается равной 100, поэтому
// «сдвиг штриха» 100 − процент сразу даёт дугу нужной длины
function createRing(percent, key, className) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 100 100");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("ring", className);
  svg.classList.toggle("ring-full", percent === 100);
  svg.classList.toggle("ring-empty", percent === 0);

  const track = document.createElementNS(SVG_NS, "circle");
  const bar = document.createElementNS(SVG_NS, "circle");
  for (const circle of [track, bar]) {
    circle.setAttribute("cx", "50");
    circle.setAttribute("cy", "50");
    circle.setAttribute("r", "42");
  }
  track.classList.add("ring-track");
  bar.classList.add("ring-bar");
  bar.setAttribute("pathLength", "100");
  bar.style.strokeDashoffset = 100 - percent;
  svg.append(track, bar);

  // Дуга плавно дорисовывается от прошлого значения до нового
  const from = lastShown.has(key) ? lastShown.get(key) : 0;
  lastShown.set(key, percent);
  if (from !== percent && !REDUCED_MOTION.matches) {
    bar.animate([{ strokeDashoffset: 100 - from }, { strokeDashoffset: 100 - percent }], {
      duration: 800,
      easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
    });
  }
  return svg;
}

// Число, которое при изменении «прокручивается» вверх или вниз, как в счётчике
function createRollingNumber(value, key) {
  const number = createElement("span", "rolling-number", String(value));
  const previous = lastShown.get(key);
  lastShown.set(key, value);
  if (previous !== undefined && previous !== value) {
    number.classList.add(value > previous ? "roll-up" : "roll-down");
  }
  return number;
}

// Процент в центре большого кольца плавно отсчитывается до нового значения
function countUp(element, from, to, suffix) {
  if (from === to || REDUCED_MOTION.matches) {
    element.textContent = to + suffix;
    return;
  }
  // Сразу показываем старое значение: иначе до первого кадра анимации центр кольца был бы пуст
  element.textContent = from + suffix;
  const start = performance.now();
  const duration = 800;
  const step = (now) => {
    const progress = Math.min((now - start) / duration, 1);
    // Сначала быстро, к концу медленнее
    const eased = 1 - Math.pow(1 - progress, 3);
    element.textContent = Math.round(from + (to - from) * eased) + suffix;
    if (progress < 1) {
      requestAnimationFrame(step);
    }
  };
  requestAnimationFrame(step);
}

function createProgress(subject) {
  const wrapper = createElement("div", "progress");
  if (subject.works.length === 0) {
    wrapper.append(createElement("p", "progress-text", "Работ пока нет"));
    return wrapper;
  }
  const submitted = countSubmitted(subject);
  const total = subject.works.length;
  const percent = getPercent(submitted, total);

  const text = createElement("p", "progress-text");
  text.append(
    "Сдано ",
    createRollingNumber(submitted, "done-" + subject.id),
    " из " + total
  );
  const percentText = createElement("span", "progress-percent", percent + " %");
  wrapper.append(createRing(percent, "ring-" + subject.id, "ring-small"), text, percentText);
  return wrapper;
}

// Выпадающий список обычно шириной с самый длинный вариант.
// Подгоняем ширину под выбранный текст, чтобы статус помещался рядом с названием
const measureContext = document.createElement("canvas").getContext("2d");

function fitSelectWidth(select, font) {
  measureContext.font = font;
  const textWidth = measureContext.measureText(select.selectedOptions[0].text).width;
  select.style.width = Math.ceil(textWidth) + 48 + "px";
}

// Текст внутри обычного выпадающего списка не переносится на вторую строку,
// поэтому длинный статус не помещался рядом с названием.
// Решение: «таблетка» — это обычный текст, а прозрачный список лежит поверх неё.
// Нажатие попадает в список, и телефон открывает привычный выбор статуса
function createStatusSelect(subject, work) {
  const select = createSelect("status", WORK_STATUS_LABELS, work.status);
  select.id = "status-" + work.id;
  select.className = "status-select";
  select.setAttribute("aria-label", "Статус работы «" + work.title + "»");
  select.addEventListener("change", () => changeWorkStatus(subject, work, select.value));

  const pill = createElement("span", "status status-" + work.status);
  // Неразрывный пробел перед тире: тире не переносится в начало второй строки
  const text = WORK_STATUS_LABELS[work.status].replace(" —", " —");
  pill.append(createElement("span", "status-label", text), select);
  return pill;
}

function createWorkRow(subject, work) {
  const row = createElement("li", "work");
  // Нажатие на название открывает форму: там работу можно изменить или удалить
  const main = createElement("button", "work-main");
  main.type = "button";
  main.title = "Изменить работу";
  main.addEventListener("click", () => openWorkForm(subject, work));
  main.append(
    createElement("span", "work-title", work.title),
    createElement("span", "work-type", WORK_TYPE_LABELS[work.type])
  );
  if (work.note !== "") {
    main.append(createElement("span", "work-note", work.note));
  }
  row.append(main, createStatusSelect(subject, work));
  return row;
}

// Список работ карточки: works — какие работы показать, emptyText — что написать, если их нет
function createWorkList(subject, works, emptyText) {
  if (works.length === 0) {
    return createElement("p", "work-empty", emptyText);
  }
  const list = createElement("ul", "work-list");
  list.append(...works.map((work) => createWorkRow(subject, work)));
  return list;
}

// Какие работы показать в обычной карточке и что написать, если их нет
function getSubjectWorksView(subject) {
  const emptyText = subject.works.length === 0 ? "" : "Нет работ, подходящих под фильтр.";
  return { works: sortWorks(subject.works.filter(matchesFilter)), emptyText: emptyText };
}

// В карточке долга — только несданные работы
function getDebtWorksView(subject) {
  return {
    works: sortWorks(getUnsubmittedWorks(subject)),
    emptyText: "Несданных работ нет. Осталось закрыть сам предмет.",
  };
}

function isFilterActive() {
  return workFilter.status !== "all" || workFilter.type !== "all";
}

// Разворачивает или сворачивает карточку.
// Страница не перерисовывается целиком: меняется только класс карточки,
// и CSS плавно меняет высоту списка работ
function toggleSubject(subject, toggle) {
  const expanded = !expandedSubjects.has(subject.id);
  if (expanded) {
    expandedSubjects.add(subject.id);
  } else {
    expandedSubjects.delete(subject.id);
  }
  const card = toggle.closest(".card");
  card.classList.toggle("is-expanded", expanded);
  toggle.setAttribute("aria-expanded", String(expanded));
  // inert: в свёрнутой карточке работы скрыты и не получают фокус с клавиатуры
  card.querySelector(".card-details").inert = !expanded;
}

// Заголовок карточки — большая кнопка: нажатие в любом месте сворачивает и разворачивает
function createCardToggle(subject, expanded, locked) {
  const toggle = createElement("button", "card-toggle");
  toggle.type = "button";
  toggle.id = "toggle-" + subject.id;
  toggle.disabled = locked;
  toggle.setAttribute("aria-expanded", String(expanded));
  toggle.addEventListener("click", () => toggleSubject(subject, toggle));

  const text = createElement("span", "card-toggle-text");
  text.append(createElement("span", "card-title", subject.name), createSubjectMeta(subject));
  if (isSubjectComplete(subject) && subjectPassed(subject)) {
    text.append(createElement("span", "passed-badge", "✓ Сдано"));
  }
  const chevron = createElement("span", "card-chevron");
  chevron.append(createIcon("chevron"));
  toggle.append(text, chevron);

  const heading = createElement("h3", "card-heading");
  heading.append(toggle);
  return heading;
}

// То, что видно только в развёрнутой карточке
function createCardDetails(subject, view) {
  const nodes = [];
  if (view.works.length > 0 || view.emptyText !== "") {
    nodes.push(createWorkList(subject, view.works, view.emptyText));
  }
  nodes.push(
    createRowButton("Добавить работу", () => openWorkForm(subject, null), "", "plus"),
    createRowButton("Изменить предмет", () => openSubjectForm(subject, false))
  );
  return nodes;
}

// Итог доступен прямо в карточке, даже когда работы свёрнуты.
function createSubjectResult(subject) {
  const labels = getResultLabels(subject);
  const row = createElement("label", "subject-result");
  const select = createSelect("subjectResult", labels, subject.result);
  select.className = "status-select";
  select.setAttribute("aria-label", CONTROL_LABELS[subject.control] + ": итог по предмету «" + subject.name + "»");
  select.addEventListener("change", () => {
    subject.result = select.value;
    updateData();
  });
  const pill = createElement("span", "status result-" + subject.result);
  pill.append(createElement("span", "status-label", labels[subject.result]), select);
  row.append(createElement("span", "result-title", CONTROL_LABELS[subject.control]), pill);
  return row;
}

function createSubjectCard(subject, getWorksView) {
  const view = getWorksView(subject);
  // При включённом фильтре карточки открыты: иначе результат фильтра не был бы виден
  const locked = getWorksView === getSubjectWorksView && isFilterActive();
  const expanded = locked || expandedSubjects.has(subject.id);

  // Работы есть в карточке всегда, а свёрнутая карточка просто прячет их с нулевой высотой.
  // Внутренняя обёртка нужна для плавной анимации высоты (см. .card-details в style.css)
  const inner = createElement("div", "card-details-inner");
  inner.append(...createCardDetails(subject, view));
  const details = createElement("div", "card-details");
  details.append(inner);
  details.inert = !expanded;

  const card = createElement("article", "card group");
  card.classList.toggle("is-expanded", expanded);
  if (subject.cardColor) {
    card.style.setProperty("--card-color", subject.cardColor);
    card.classList.add("tinted");
  }
  card.append(createCardToggle(subject, expanded, locked), createProgress(subject), createSubjectResult(subject), details);
  return card;
}

// Сколько колонок карточек помещается. Значения совпадают с @media в style.css
const TWO_COLUMNS = window.matchMedia("(min-width: 900px)");
const THREE_COLUMNS = window.matchMedia("(min-width: 1300px)");

function getColumnCount() {
  if (THREE_COLUMNS.matches) {
    return 3;
  }
  return TWO_COLUMNS.matches ? 2 : 1;
}

// Карточки раскладываются по колонкам по очереди: 1-я, 2-я, 3-я, снова 1-я...
// У каждой колонки своя высота, поэтому открытая карточка сдвигает вниз
// только карточки своей колонки, а соседние остаются на месте
function createCardList(subjects, getWorksView) {
  const count = getColumnCount();
  const columns = [];
  for (let i = 0; i < count; i++) {
    columns.push(createElement("div", "card-column"));
  }
  subjects.forEach((subject, index) => {
    columns[index % count].append(createSubjectCard(subject, getWorksView));
  });

  const list = createElement("div", "card-list");
  list.style.setProperty("--columns", count);
  list.append(...columns);
  return list;
}

// Заголовок вкладки крупным шрифтом и круглая кнопка «+», как в приложениях iPhone
function createPageHeader(title, addLabel, onAdd) {
  const header = createElement("div", "page-header");
  header.append(createElement("h2", "large-title", title));
  if (onAdd) {
    const add = createButton("", "add-button", onAdd);
    add.setAttribute("aria-label", addLabel);
    add.title = addLabel;
    add.append(createIcon("plus"));
    header.append(add);
  }
  return header;
}

// Фильтр работ: варианты списка — «Все» плюс все статусы или типы
function createFilterSelect(labelText, filterKey, labels) {
  const select = createSelect(filterKey, { all: "Все", ...labels }, workFilter[filterKey]);
  select.addEventListener("change", () => {
    workFilter[filterKey] = select.value;
    render();
  });
  fitSelectWidth(select, "17px " + FONT_FAMILY);
  const field = createField(labelText, select);
  field.classList.add("field-inline");
  return field;
}

function createWorkFilter() {
  const filter = createGroup(
    createFilterSelect("Статус работ", "status", WORK_STATUS_LABELS),
    createFilterSelect("Тип работ", "type", WORK_TYPE_LABELS)
  );
  filter.classList.add("filter");
  return filter;
}

// Подсказка первого запуска: показывает только то, что ещё не сделано
function createFirstRunHint() {
  const hasNoSubjects = data.subjects.length === 0;
  const hasNoSemester = data.currentSemester === null;
  if (!hasNoSubjects && !hasNoSemester) {
    return null;
  }
  const text = createElement("div", "hint-text");
  const list = createElement("ul", "hint-list");
  if (hasNoSubjects) {
    list.append(createElement("li", "", "Добавь первый предмет"));
  }
  if (hasNoSemester) {
    list.append(createElement("li", "", "Укажи текущий семестр"));
  }
  text.append(createElement("h2", "hint-title", "С чего начать"), list);

  const hint = createElement("section", "group hint");
  hint.append(text);
  if (hasNoSubjects) {
    hint.append(createRowButton("Добавить предмет", openNewSubjectForm, "", "plus"));
  }
  if (hasNoSemester) {
    hint.append(createRowButton("Указать семестр", openSettings));
  }
  return hint;
}

// Сворачиваемый блок для сданных предметов прошлых семестров
function createClosedBlock(subjects) {
  const block = createElement("details", "closed-block");
  block.open = closedBlockOpen;
  block.addEventListener("toggle", () => {
    closedBlockOpen = block.open;
  });
  block.append(
    createElement("summary", "closed-summary", "Закрытые предметы (" + subjects.length + ")"),
    createCardList(subjects, getSubjectWorksView)
  );
  return block;
}

function renderSubjectsTab() {
  const active = data.subjects.filter(isActive);
  const closed = data.subjects.filter(isClosed);
  const nodes = [createPageHeader("Предметы", "Добавить предмет", openNewSubjectForm)];
  const hint = createFirstRunHint();

  if (hint) {
    nodes.push(hint);
  }
  if (data.subjects.length > 0) {
    nodes.push(createWorkFilter());
  }
  if (active.length > 0) {
    nodes.push(createCardList(active, getSubjectWorksView));
  } else if (data.subjects.length > 0) {
    nodes.push(createElement("p", "empty-message", "В текущем семестре предметов пока нет."));
  }
  if (closed.length > 0) {
    nodes.push(createClosedBlock(closed));
  }
  return nodes;
}

function renderDebtsTab() {
  const nodes = [createPageHeader("Долги", "Добавить долг", openNewDebtForm)];
  const debts = data.subjects.filter(isDebt);

  if (data.currentSemester === null) {
    nodes.push(createElement("p", "empty-message", "Укажи текущий семестр в настройках, и здесь появятся долги."));
  } else if (debts.length === 0) {
    nodes.push(createElement("p", "empty-message", "Долгов нет. Все прошлые семестры закрыты."));
  } else {
    nodes.push(createCardList(debts, getDebtWorksView));
  }
  return nodes;
}

/* ===== Узорный аватар ===== */
// Узор рисуется из ФИО: одно и то же имя всегда даёт один и тот же узор,
// а разные имена — разные. Нажатие на аватар меняет «номер узора» (avatarSeed)

// Превращает строку в число (хеш FNV-1a). Похожие строки дают совсем разные числа
function hashString(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

// Генератор «случайных» чисел от 0 до 1 (mulberry32).
// Из одного и того же начального числа он всегда выдаёт одну и ту же последовательность
function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let avatarCount = 0; // для уникальных id градиентов внутри SVG

function createSvgElement(tag, attributes) {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value);
  }
  return element;
}

// Одна фигура узора: круг, кольцо, повёрнутый квадрат или треугольник
function createAvatarShape(random) {
  const x = 10 + random() * 80;
  const y = 10 + random() * 80;
  const size = 22 + random() * 38;
  const fill = "rgba(255, 255, 255, " + (0.16 + random() * 0.34).toFixed(2) + ")";
  const kind = Math.floor(random() * 4);
  if (kind === 0) {
    return createSvgElement("circle", { cx: x, cy: y, r: size / 2, fill });
  }
  if (kind === 1) {
    return createSvgElement("circle", { cx: x, cy: y, r: size / 2.4, fill: "none", stroke: fill, "stroke-width": 7 });
  }
  if (kind === 2) {
    return createSvgElement("rect", {
      x: x - size / 2, y: y - size / 2, width: size, height: size, rx: size / 5, fill,
      transform: "rotate(" + Math.round(random() * 90) + " " + x + " " + y + ")",
    });
  }
  const h = size * 0.9;
  return createSvgElement("path", {
    d: "M" + x + " " + (y - h / 2) + "L" + (x + h / 2) + " " + (y + h / 2) + "L" + (x - h / 2) + " " + (y + h / 2) + "Z",
    fill,
    transform: "rotate(" + Math.round(random() * 360) + " " + x + " " + y + ")",
  });
}

function createAvatarPattern(fullName, seed) {
  const random = createRandom(hashString(fullName.trim().toLowerCase() + "#" + seed));
  const id = "avatar-gradient-" + avatarCount++;
  const hue = Math.round(random() * 360);
  const hue2 = Math.round(hue + 40 + random() * 100) % 360;
  const angle = random();

  const svg = createSvgElement("svg", { viewBox: "0 0 100 100", "aria-hidden": "true" });
  const gradient = createSvgElement("linearGradient", {
    id, x1: angle, y1: 0, x2: 1 - angle, y2: 1,
  });
  gradient.append(
    createSvgElement("stop", { offset: 0, "stop-color": "hsl(" + hue + " 75% 58%)" }),
    createSvgElement("stop", { offset: 1, "stop-color": "hsl(" + hue2 + " 70% 38%)" })
  );
  const defs = createSvgElement("defs", {});
  defs.append(gradient);
  svg.append(defs, createSvgElement("rect", { width: 100, height: 100, fill: "url(#" + id + ")" }));
  for (let i = 0; i < 3; i++) {
    svg.append(createAvatarShape(random));
  }
  return svg;
}

function getProfileName() {
  return data.profile.fullName.trim() || "Студент";
}

// Узор и имя обновляются прямо во время ввода ФИО
function updateProfileCard() {
  const avatar = document.querySelector(".avatar");
  if (avatar) {
    avatar.replaceChildren(createAvatarPattern(data.profile.fullName, data.avatarSeed));
    document.querySelector(".profile-name").textContent = getProfileName();
  }
}

// Нажатие на аватар — следующий узор, с небольшим поворотом
function nextAvatarPattern(avatar) {
  data.avatarSeed = (data.avatarSeed + 1) % 1000000;
  saveData();
  avatar.replaceChildren(createAvatarPattern(data.profile.fullName, data.avatarSeed));
  avatar.classList.remove("avatar-change");
  void avatar.offsetWidth;
  avatar.classList.add("avatar-change");
}

/* ===== Прогресс семестра в профиле ===== */

function createSemesterProgress() {
  const subjects = data.subjects.filter(isActive);
  const works = subjects.flatMap((subject) => subject.works);
  const submitted = works.filter((work) => work.status === "submitted").length;
  const percent = getPercent(submitted, works.length);

  const ringBox = createElement("div", "big-ring");
  const value = createElement("span", "big-ring-value");
  const previous = lastShown.has("semester-percent") ? lastShown.get("semester-percent") : 0;
  ringBox.append(createRing(percent, "ring-semester", "ring-big"), value);
  countUp(value, previous, percent, "%");
  lastShown.set("semester-percent", percent);

  const text = createElement("div", "big-ring-text");
  if (works.length === 0) {
    text.append(
      createElement("span", "card-title", "Работ пока нет"),
      createElement("span", "card-meta", "Добавь работы в предметы текущего семестра, и здесь появится прогресс.")
    );
  } else {
    text.append(
      createElement("span", "card-title", percent === 100 ? "Семестр закрыт!" : "Семестр закрыт на " + percent + " %"),
      createElement("span", "card-meta", "Сдано " + submitted + " из " + works.length + " работ · предметов: " + subjects.length)
    );
  }
  const group = createElement("div", "group semester-progress");
  group.append(ringBox, text);
  return group;
}

// Поле профиля сохраняется сразу при вводе, поэтому кнопка «Сохранить» не нужна
function createProfileField(field) {
  const input = createInput(field.key, "text", data.profile[field.key]);
  input.addEventListener("input", () => {
    data.profile[field.key] = input.value;
    saveData();
    updateProfileCard();
  });
  return createField(field.label, input);
}

function getCurrentStudyText() {
  if (data.currentSemester === null) {
    return "Семестр не указан. Его можно задать в настройках.";
  }
  return formatSemester(data.currentSemester);
}

function createProfileCard() {
  const avatar = createElement("button", "avatar");
  avatar.type = "button";
  avatar.setAttribute("aria-label", "Сменить узор аватара");
  avatar.title = "Сменить узор";
  avatar.append(createAvatarPattern(data.profile.fullName, data.avatarSeed));
  avatar.addEventListener("click", () => nextAvatarPattern(avatar));
  const text = createElement("div", "profile-card-text");
  text.append(
    createElement("span", "card-title profile-name", getProfileName()),
    createElement("span", "card-meta", getCurrentStudyText())
  );
  const card = createElement("div", "group profile-card");
  card.append(avatar, text);
  return card;
}

function renderProfileTab() {
  const profile = createElement("div", "profile");
  profile.append(
    createProfileCard(),
    createSemesterProgress(),
    createSectionHeader("О себе"),
    createGroup(...PROFILE_FIELDS.map(createProfileField)),
    createFootnote("Сохраняется автоматически и хранится только на этом устройстве. Профиль попадает и в файл экспорта, поэтому не выкладывай этот файл в открытый доступ.")
  );
  return [createPageHeader("Профиль"), profile];
}

function renderTabs() {
  for (const tab of document.querySelectorAll(".tab")) {
    if (tab.dataset.tab === currentTab) {
      tab.setAttribute("aria-current", "page");
    } else {
      tab.removeAttribute("aria-current");
    }
  }
  // Красный кружок с числом долгов на вкладке
  const debtCount = data.subjects.filter(isDebt).length;
  const badge = document.getElementById("debt-badge");
  // Число долгов изменилось: кружок подпрыгивает
  if (lastShown.has("debts") && lastShown.get("debts") !== debtCount) {
    badge.classList.remove("badge-bump");
    void badge.offsetWidth;
    badge.classList.add("badge-bump");
  }
  lastShown.set("debts", debtCount);
  badge.textContent = debtCount;
  badge.hidden = debtCount === 0;
}

// Какая функция рисует какую вкладку
const TAB_RENDERERS = {
  subjects: renderSubjectsTab,
  debts: renderDebtsTab,
  profile: renderProfileTab,
};

function render() {
  updateSnow();
  applyTheme();
  renderTabs();
  document.getElementById("content").replaceChildren(...TAB_RENDERERS[currentTab]());
}

/* ===== 13. Запуск ===== */

function selectTab(tabName) {
  if (tabName === currentTab) {
    return;
  }
  currentTab = tabName;
  render();
  window.scrollTo(0, 0);
  // Новая вкладка плавно появляется. Класс снимаем и ставим заново,
  // а offsetWidth заставляет браузер заметить это, чтобы анимация началась сначала
  const content = document.getElementById("content");
  content.classList.remove("tab-enter");
  void content.offsetWidth;
  content.classList.add("tab-enter");
}

for (const tab of document.querySelectorAll(".tab")) {
  tab.addEventListener("click", () => selectTab(tab.dataset.tab));
}
document.getElementById("settings-button").addEventListener("click", openSettings);
// Ширина окна изменилась так, что меняется число колонок: раскладываем карточки заново
TWO_COLUMNS.addEventListener("change", render);
THREE_COLUMNS.addEventListener("change", render);

// Манифест даёт иконку на главном экране Android и компьютера. При открытии
// двойным кликом браузер не может его прочитать и пишет ошибку, поэтому там не подключаем
function addManifestLink() {
  if (location.protocol === "file:") {
    return;
  }
  const link = createElement("link");
  link.rel = "manifest";
  link.href = "manifest.webmanifest";
  document.head.append(link);
}

/* ===== Живой фон и блик на карточках ===== */

// Фон чуть сдвигается вслед за мышью или наклоном телефона — эффект глубины (параллакс).
// Новое положение записываем не на каждое событие, а раз в кадр (requestAnimationFrame)
function setupParallax() {
  if (REDUCED_MOTION.matches) {
    return;
  }
  const backdrop = document.querySelector(".backdrop");
  const range = 24; // насколько пикселей фон может сдвинуться
  let target = { x: 0, y: 0 };
  let scheduled = false;
  const apply = () => {
    scheduled = false;
    backdrop.style.setProperty("--parallax-x", (target.x * range).toFixed(1) + "px");
    backdrop.style.setProperty("--parallax-y", (target.y * range).toFixed(1) + "px");
  };
  const move = (x, y) => {
    // x и y от −1 до 1; фон движется в обратную сторону, поэтому минус
    target = { x: -Math.max(-1, Math.min(1, x)), y: -Math.max(-1, Math.min(1, y)) };
    if (!scheduled) {
      scheduled = true;
      requestAnimationFrame(apply);
    }
  };

  if (window.matchMedia("(pointer: fine)").matches) {
    window.addEventListener("pointermove", (event) => {
      move((event.clientX / window.innerWidth) * 2 - 1, (event.clientY / window.innerHeight) * 2 - 1);
    });
  }
  // Наклон телефона: gamma — влево-вправо, beta — к себе и от себя.
  // Начальный наклон считаем «нулём», ведь телефон обычно держат под углом
  let baseBeta = null;
  window.addEventListener("deviceorientation", (event) => {
    if (event.gamma === null || event.beta === null) {
      return;
    }
    if (baseBeta === null) {
      baseBeta = event.beta;
    }
    move(event.gamma / 30, (event.beta - baseBeta) / 30);
  });
}

// Блик на стеклянных карточках скользит при прокрутке страницы
function setupCardShine() {
  if (REDUCED_MOTION.matches) {
    return;
  }
  let scheduled = false;
  window.addEventListener("scroll", () => {
    if (scheduled) {
      return;
    }
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      // Блик ходит туда-обратно: значение растёт до 100, затем убывает до 0
      const phase = (window.scrollY * 0.12) % 200;
      document.documentElement.style.setProperty("--shine", (phase > 100 ? 200 - phase : phase).toFixed(1));
    });
  }, { passive: true });
}

addManifestLink();
setupParallax();
setupCardShine();
render();

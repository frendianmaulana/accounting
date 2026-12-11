// import rumus from "./script2";
const transactionForm = document.getElementById("transaction-form");
const descriptionInput = document.getElementById("description");
const amountInput = document.getElementById("amount");
const transactionList = document.getElementById("transaction-list");
const totalIncomeEl = document.getElementById("total-income");
const totalExpenseEl = document.getElementById("total-expense");
const balanceEl = document.getElementById("balance");
const resetButton = document.getElementById("reset-button");
const editIdInput = document.getElementById("edit-id");
const addButton = document.getElementById("add-button");
const cancelEditButton = document.getElementById("cancel-edit-button");
const searchInput = document.getElementById("search-input");
const filterButtons = document.querySelectorAll(".filter-btn");
const previewPrintButton = document.getElementById("preview-print");
const infoButton = document.getElementById("info-button");
const roundButton = document.getElementById("round-button");

// --- RESPONSIVE ---
const mobileMedia = window.matchMedia("(max-width: 575.98px)");
const isSmallScreen = () => mobileMedia.matches;

// ========================================================
//  HELPERS: konversi nilai → string digit (BigInt-friendly)
// ========================================================

/** Ambil digit murni dari Number, BigInt, atau string (tanpa pemisah). */
const toDigits = (value) => {
  if (value === null || value === undefined) return "";
  if (typeof value === "bigint") return value < 0n ? (-value).toString() : value.toString();
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value === 0) return "0";
    // Intl expand notasi eksponensial (mis. 1e22 → "10000000000000000000000")
    return new Intl.NumberFormat("en-US", { useGrouping: false, maximumFractionDigits: 0 }).format(Math.round(value));
  }
  return String(value).replace(/\D/g, "");
};

/** Beri titik ribuan pada digit string. */
const groupDigits = (digits) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");

/** Ubah string digit → BigInt (0n untuk string kosong). */
const digitsToBigInt = (digits) => (digits ? BigInt(digits) : 0n);

// ========================================================
//  FORMATTERS
// ========================================================

/** Rp dengan pemisah ribuan, aman untuk BigInt / angka raksasa. */
const formatCurrency = (value) => {
  let big;
  if (typeof value === "bigint") big = value;
  else if (typeof value === "number") {
    if (!Number.isFinite(value)) return "Rp 0";
    big = BigInt(Math.round(value));
  } else {
    const digits = toDigits(value);
    if (!digits) return "Rp 0";
    big = BigInt(digits);
  }
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(big);
};

/**
 * Format angka → versi pendek ala Indonesia (string-based, bebas presisi).
 *   1_500_000         → "1,5 Juta"
 *   1_000_000_000_000 → "1 T"
 *   1e33              → "1 Des"
 */
const formatShortNumber = (value) => {
  const digits = toDigits(value);
  if (!digits || digits === "0") return "0";

  const len = digits.length;

  // Satuan skala pendek (short scale) — urut turun
  const units = [
    { exp: 33, label: "Des" }, // Desiliun
    { exp: 30, label: "Non" }, // Noniliun
    { exp: 27, label: "Okt" }, // Oktiliun
    { exp: 24, label: "Sep" }, // Septiliun
    { exp: 21, label: "Sek" }, // Sekstiliun
    { exp: 18, label: "Qu" }, // Kuintiliun
    { exp: 15, label: "Qa" }, // Kuadriliun
    { exp: 12, label: "T" }, // Triliun
    { exp: 9, label: "M" }, // Miliar
    { exp: 6, label: "Juta" },
    { exp: 3, label: "Ribu" },
  ];

  for (const { exp, label } of units) {
    if (len > exp) {
      const intPart = digits.slice(0, len - exp);
      const decDigit = digits[len - exp] || "0";
      const dec = decDigit !== "0" ? "," + decDigit : "";
      return `${intPart}${dec} ${label}`;
    }
  }
  return groupDigits(digits);
};

/** Versi ringkas ber-"Rp" untuk kartu ringkasan (di bawah 1 juta tetap penuh). */
const formatCompactCurrency = (value) => {
  const big = typeof value === "bigint" ? value : digitsToBigInt(toDigits(value));
  const neg = big < 0n;
  const absBig = neg ? -big : big;
  const sign = neg ? "-" : "";

  if (absBig < 1_000_000n) return formatCurrency(value);
  return `${sign}Rp ${formatShortNumber(absBig.toString())}`;
};

/** Tanggal/waktu. compact=true → versi pendek untuk HP. */
const formatDateTime = (isoString, compact = false) => {
  if (!isoString) return "";
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) {
      return new Date().toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
    }
    return date.toLocaleString("id-ID", compact ? { dateStyle: "short", timeStyle: "short" } : { dateStyle: "long", timeStyle: "short" });
  } catch (e) {
    console.error("Error formatting date:", isoString, e);
    return new Date().toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
  }
};

/** Escape HTML untuk deskripsi. */
const escapeHTML = (str) => String(str ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// --- SweetAlert2 Toast ---
const showToast = (icon, title) => {
  const Toast = Swal.mixin({
    toast: true,
    position: "top-end",
    showConfirmButton: false,
    timer: 2000,
    timerProgressBar: true,
    customClass: { popup: "rounded-4 shadow-lg border-0" },
    didOpen: (toast) => {
      toast.onmouseenter = Swal.stopTimer;
      toast.onmouseleave = Swal.resumeTimer;
    },
  });
  Toast.fire({ icon, title });
};
window.showToast = showToast;

// ========================================================
//  STATE
// ========================================================
// Migrasi otomatis: kalau ada tx.amount lama berbentuk Number, ubah ke string digit.
let transactions = (JSON.parse(localStorage.getItem("transactions_wa")) || []).map((tx) => ({
  ...tx,
  amount: toDigits(tx.amount),
}));

let editingId = null;
let currentFilter = "all";
let currentSearchQuery = "";

// ========================================================
//  AMOUNT INPUT: ribuan + auto-compact (bebas presisi)
// ========================================================
let amountRawValue = ""; // string digit
let amountIsCompact = false;
let amountCompactText = "";
const AMOUNT_MAX_DIGITS = 36; // muat sampai 9,9 Des (10^33)

const measureAmountText = (() => {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  return (text) => {
    const s = getComputedStyle(amountInput);
    ctx.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    return ctx.measureText(text).width;
  };
})();

const getAmountAvailableWidth = () => {
  const s = getComputedStyle(amountInput);
  const pad = (parseFloat(s.paddingLeft) || 0) + (parseFloat(s.paddingRight) || 0);
  return amountInput.clientWidth - pad;
};

/** Format penuh (dengan titik ribuan) dari string digit. */
const formatAmountFull = (raw) => {
  const digits = toDigits(raw);
  return digits ? groupDigits(digits) : "";
};

const renderAmountInput = () => {
  if (!amountRawValue) {
    amountInput.value = "";
    amountIsCompact = false;
    amountCompactText = "";
    amountInput.removeAttribute("title");
    return;
  }

  const full = formatAmountFull(amountRawValue);
  const avail = getAmountAvailableWidth();
  const fits = avail > 0 ? measureAmountText(full) <= avail - 4 : full.length <= 11;

  if (fits) {
    amountInput.value = full;
    amountIsCompact = false;
    amountCompactText = "";
    amountInput.title = full;
  } else {
    const compact = `≈ ${formatShortNumber(amountRawValue)}`;
    amountInput.value = compact;
    amountIsCompact = true;
    amountCompactText = compact;
    amountInput.title = full;
  }
};

const setAmountValue = (value) => {
  amountRawValue = toDigits(value).slice(0, AMOUNT_MAX_DIGITS);
  renderAmountInput();
};

const resetAmountInput = () => {
  amountRawValue = "";
  amountIsCompact = false;
  amountCompactText = "";
  amountInput.value = "";
  amountInput.removeAttribute("title");
};

amountInput.addEventListener("input", () => {
  const v = amountInput.value;

  if (v === "") {
    amountRawValue = "";
  } else if (amountIsCompact) {
    if (v.startsWith(amountCompactText)) {
      const extra = v.slice(amountCompactText.length).replace(/\D/g, "");
      if (extra) amountRawValue = (amountRawValue + extra).slice(0, AMOUNT_MAX_DIGITS);
    } else if (amountCompactText.startsWith(v)) {
      amountRawValue = amountRawValue.slice(0, -1);
    } else {
      amountRawValue = v.replace(/\D/g, "").slice(0, AMOUNT_MAX_DIGITS);
    }
  } else {
    amountRawValue = v.replace(/\D/g, "").slice(0, AMOUNT_MAX_DIGITS);
  }

  renderAmountInput();
});

let amountResizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(amountResizeTimer);
  amountResizeTimer = setTimeout(() => {
    renderAmountInput();
    renderTransactions();
  }, 150);
});

if (typeof mobileMedia.addEventListener === "function") {
  mobileMedia.addEventListener("change", () => renderTransactions());
} else if (typeof mobileMedia.addListener === "function") {
  mobileMedia.addListener(() => renderTransactions());
}

// --- Tombol Bulatkan (BigInt agar aman untuk angka raksasa) ---
const roundToNearestBig = (digits, kelipatan = 1000n, mode = "nearest") => {
  const n = digitsToBigInt(digits);
  if (n <= 0n) return 0n;
  const k = BigInt(kelipatan);

  switch (mode) {
    case "up":
      return ((n + k - 1n) / k) * k;
    case "down":
      return (n / k) * k;
    default: {
      const q = n / k;
      const r = n % k;
      return (r * 2n >= k ? q + 1n : q) * k;
    }
  }
};

if (roundButton) {
  roundButton.addEventListener("click", () => {
    const raw = digitsToBigInt(amountRawValue);

    if (raw <= 0n) {
      showToast("warning", "Isi nominal dulu sebelum dibulatkan!");
      return;
    }

    const rounded = roundToNearestBig(amountRawValue, 1000n, "nearest");

    if (rounded === raw) {
      showToast("info", "Nominal sudah bulat: " + formatAmountFull(amountRawValue));
      return;
    }

    amountRawValue = rounded.toString().slice(0, AMOUNT_MAX_DIGITS);
    renderAmountInput();

    showToast("success", `Dibulatkan: ${formatShortNumber(raw.toString())} → ${formatShortNumber(rounded.toString())}`);
  });
}

// ========================================================
//  RENDER DAFTAR TRANSAKSI
// ========================================================
const renderTransactionItem = (transaction) => {
  const { id, type, description, amount, timestamp } = transaction;
  const item = document.createElement("div");
  item.classList.add("transaction-item-wrapper", "w-100", "mb-2");
  item.dataset.id = id;

  const isIncome = type === "income";
  const amountSign = isIncome ? "+" : "-";
  const amountColor = isIncome ? "text-success" : "text-danger";
  const borderAccent = isIncome ? "border-start border-4 border-success" : "border-start border-4 border-danger";
  const iconBg = isIncome ? "bg-success-subtle text-success" : "bg-danger-subtle text-danger";
  const directionIcon = isIncome ? "bi-arrow-down-left" : "bi-arrow-up-right";
  const badgeLabel = isIncome ? "Masuk" : "Keluar";
  const badgeColor = isIncome ? "bg-success-subtle text-success" : "bg-danger-subtle text-danger";

  const small = isSmallScreen();
  const amountText = small ? formatCompactCurrency(amount) : formatCurrency(amount);
  const amountTitle = formatCurrency(amount);

  const dateText = formatDateTime(timestamp, small);
  const dateTitle = formatDateTime(timestamp, false);

  const safeDesc = escapeHTML(description || "(Tanpa Keterangan)");

  item.innerHTML = `
      <div class="card transaction-card rounded-4 p-3 ${borderAccent} shadow-sm position-relative">
        <div class="d-flex align-items-start justify-content-between gap-2">
          <div class="d-flex align-items-start gap-2 flex-grow-1" style="min-width: 0;">
            <div class="icon-badge rounded-circle d-flex align-items-center justify-content-center ${iconBg}">
              <i class="bi ${directionIcon}"></i>
            </div>
            <div class="flex-grow-1" style="min-width: 0;">
              <div class="d-flex flex-wrap align-items-center gap-1 mb-1">
                <span class="badge ${badgeColor} rounded-pill px-2 py-0" style="font-size: 0.65rem;">
                  ${badgeLabel}
                </span>
                <span class="text-muted small d-inline-flex align-items-center gap-1" style="font-size: 0.7rem;" title="${dateTitle}">
                  <i class="far fa-clock"></i>
                  ${dateText}
                </span>
              </div>
              <h6 class="fw-bold mb-0 text-dark" style="word-break: break-word; overflow-wrap: anywhere;" title="${safeDesc}">
                ${safeDesc}
              </h6>
            </div>
          </div>

          <div class="text-end flex-shrink-0">
            <div class="fw-bolder fs-6 ${amountColor}" style="white-space: nowrap;" title="${amountTitle}">
              ${amountSign} ${amountText}
            </div>
            <div class="transaction-actions mt-1 d-flex gap-1 justify-content-end">
              <button type="button" class="btn btn-sm btn-light border text-primary edit-btn rounded-circle p-1 d-flex align-items-center justify-content-center" style="width: 28px; height: 28px;" title="Edit Transaksi">
                <i class="fas fa-pen-to-square" style="font-size: 0.75rem;"></i>
              </button>
              <button type="button" class="btn btn-sm btn-light border text-danger delete-btn rounded-circle p-1 d-flex align-items-center justify-content-center" style="width: 28px; height: 28px;" title="Hapus Transaksi">
                <i class="fas fa-trash-can" style="font-size: 0.75rem;"></i>
              </button>
            </div>
          </div>
        </div>
      </div>
    `;

  return item;
};

const renderTransactions = () => {
  transactionList.innerHTML = "";

  let filtered = [...transactions].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

  if (currentFilter !== "all") filtered = filtered.filter((tx) => tx.type === currentFilter);

  if (currentSearchQuery.trim() !== "") {
    const q = currentSearchQuery.toLowerCase();
    filtered = filtered.filter((tx) => (tx.description || "").toLowerCase().includes(q));
  }

  if (transactions.length === 0) {
    transactionList.innerHTML = `
        <div class="text-center py-5 text-muted opacity-75">
          <div class="mb-3"><i class="fas fa-receipt fa-3x text-secondary opacity-50"></i></div>
          <h6 class="fw-bold text-secondary mb-1">Belum Ada Transaksi</h6>
          <p class="small text-muted mb-0">Silakan isi data</p>
        </div>`;
  } else if (filtered.length === 0) {
    transactionList.innerHTML = `
        <div class="text-center py-5 text-muted opacity-75">
          <i class="fas fa-magnifying-glass fa-2x text-secondary opacity-50 mb-2"></i>
          <h6 class="fw-semibold text-secondary mb-1">Data Tidak Ditemukan</h6>
          <p class="small text-muted mb-0">Coba cek kata kunci pencarian atau ganti filter antum.</p>
        </div>`;
  } else {
    filtered.forEach((tx) => transactionList.appendChild(renderTransactionItem(tx)));
  }

  updateSummary();
  saveToLocalStorage();
};

// ========================================================
//  SUMMARY pakai BigInt supaya akurat sampai Des
// ========================================================
const sumByTypeBig = (type) => transactions.filter((tx) => tx.type === type).reduce((s, tx) => s + digitsToBigInt(tx.amount), 0n);

const updateSummary = () => {
  const income = sumByTypeBig("income");
  const expense = sumByTypeBig("expense");
  const balance = income - expense;

  totalIncomeEl.textContent = formatCompactCurrency(income);
  totalIncomeEl.title = formatCurrency(income);
  totalExpenseEl.textContent = formatCompactCurrency(expense);
  totalExpenseEl.title = formatCurrency(expense);
  balanceEl.textContent = formatCurrency(balance);

  balanceEl.classList.remove("text-danger", "text-success", "text-secondary");
  if (balance < 0n) balanceEl.classList.add("text-danger");
  else if (balance > 0n) balanceEl.classList.add("text-success");
  else balanceEl.classList.add("text-secondary");

  const statusBadge = document.getElementById("status-badge");
  if (statusBadge) {
    const neg = balance < 0n;
    statusBadge.className = `badge rounded-pill px-2 py-1 small fw-semibold border ${
      neg ? "bg-danger-subtle text-danger border-danger-subtle" : "bg-success-subtle text-success border-success-subtle"
    }`;
    statusBadge.innerHTML = neg ? '<i class="fas fa-triangle-exclamation me-1"></i> Minus' : '<i class="fas fa-wallet me-1"></i> Aktif';
  }
};

const saveToLocalStorage = () => {
  localStorage.setItem("transactions_wa", JSON.stringify(transactions));
};

// ========================================================
//  SUBMIT
// ========================================================
const handleFormSubmit = (e) => {
  e.preventDefault();

  const description = descriptionInput.value.trim();
  const amountStr = amountRawValue;
  const typeChecked = document.querySelector('input[name="type"]:checked');

  if (!description) return showToast("error", "Keterangan transaksi wajib diisi ya!");
  if (!amountStr || digitsToBigInt(amountStr) <= 0n) return showToast("error", "Nominal harus berupa angka lebih dari 0!");
  if (!typeChecked) return showToast("error", "Pilih tipe transaksi dulu (In / Out).");

  const type = typeChecked.value;

  // --- Cek overdraft (tidak memblokir, hanya menentukan pesan toast) ---
  let isOverdraft = false;
  if (type === "expense") {
    let availableBalance = sumByTypeBig("income") - sumByTypeBig("expense");

    if (editingId !== null) {
      const oldTx = transactions.find((tx) => tx.id === editingId);
      if (oldTx && oldTx.type === "expense") availableBalance += digitsToBigInt(oldTx.amount);
      else if (oldTx && oldTx.type === "income") availableBalance -= digitsToBigInt(oldTx.amount);
    }

    isOverdraft = digitsToBigInt(amountStr) > availableBalance;
  }
  // --------------------------------------------------------------------

  if (editingId !== null) {
    const index = transactions.findIndex((tx) => tx.id === editingId);
    if (index > -1) {
      transactions[index] = { ...transactions[index], description, amount: amountStr, type };
      if (isOverdraft) showToast("warning", "Tercatat, tapi pengeluaran melebihi saldo. Saldo akan minus.");
      else showToast("success", "Alhamdulillah, transaksi berhasil diperbarui!");
    } else {
      showToast("error", "Gagal memperbarui: Data tidak ditemukan.");
    }
    stopEditMode();
  } else {
    transactions.push({ id: Date.now(), description, amount: amountStr, type, timestamp: new Date().toISOString() });
    if (isOverdraft) showToast("warning", "Tercatat, tapi pengeluaran melebihi saldo. Saldo akan minus.");
    else showToast("success", "Alhamdulillah, transaksi berhasil dicatat!");
  }

  renderTransactions();
  resetAmountInput();
  transactionForm.reset();
};

// ========================================================
//  EDIT / DELETE / RESET
// ========================================================
const startEditMode = (id) => {
  const tx = transactions.find((t) => t.id === id);
  if (!tx) return;

  editingId = id;
  editIdInput.value = id;
  descriptionInput.value = tx.description;
  setAmountValue(tx.amount);

  const radio = document.querySelector(`input[name="type"][value="${tx.type}"]`);
  if (radio) radio.checked = true;

  addButton.innerHTML = '<i class="fas fa-floppy-disk me-1"></i> <span>Simpan Perubahan</span>';
  addButton.className = "btn btn-primary text-white fw-bold py-2 px-4 rounded-pill flex-grow-1 d-flex align-items-center justify-content-center gap-2 shadow-sm";
  addButton.title = "Simpan Perubahan";

  cancelEditButton.classList.remove("d-none");
  cancelEditButton.classList.add("d-inline-flex");

  descriptionInput.focus();
  descriptionInput.scrollIntoView({ behavior: "smooth", block: "center" });
};

const stopEditMode = () => {
  editingId = null;
  editIdInput.value = "";
  resetAmountInput();
  transactionForm.reset();

  const incomeRadio = document.querySelector('input[name="type"][value="income"]');
  if (incomeRadio) incomeRadio.checked = true;

  addButton.innerHTML = '<i class="fas fa-circle-plus me-1"></i> <span>Catat Transaksi</span>';
  addButton.className = "btn btn-gradient-emerald text-white fw-bold py-2 px-4 rounded-pill flex-grow-1 d-flex align-items-center justify-content-center gap-2 shadow-sm";
  addButton.title = "Catat Transaksi";

  cancelEditButton.classList.remove("d-inline-flex");
  cancelEditButton.classList.add("d-none");
};

const handleDelete = (id) => {
  Swal.fire({
    title: "Hapus Catatan Ini?",
    text: "Data transaksi ini bakal dihapus permanen ya akhi.",
    icon: "warning",
    showCancelButton: true,
    confirmButtonColor: "#dc3545",
    cancelButtonColor: "#6c757d",
    confirmButtonText: '<i class="fas fa-trash-can me-1"></i> Ya, Hapus!',
    cancelButtonText: "Batal",
    customClass: {
      popup: "rounded-4 shadow-lg",
      confirmButton: "btn btn-danger rounded-pill px-4",
      cancelButton: "btn btn-secondary rounded-pill px-4",
    },
    buttonsStyling: false,
  }).then((result) => {
    if (result.isConfirmed) {
      transactions = transactions.filter((tx) => tx.id !== id);
      if (editingId === id) stopEditMode();
      renderTransactions();
      showToast("success", "Transaksi berhasil dihapus.");
    }
  });
};

const handleReset = () => {
  if (transactions.length === 0) return showToast("info", "Belum ada data untuk direset");

  Swal.fire({
    title: "Reset Semua Catatan?",
    text: "PERINGATAN: Semua riwayat transaksi akan dihapus dari penyimpanan perangkat!",
    icon: "warning",
    showCancelButton: true,
    confirmButtonColor: "#dc3545",
    cancelButtonColor: "#6c757d",
    confirmButtonText: '<i class="fas fa-trash-can me-1"></i> Ya, Bersihkan Semua!',
    cancelButtonText: "Batal",
    customClass: {
      popup: "rounded-4 shadow-lg",
      confirmButton: "btn btn-danger rounded-pill px-4",
      cancelButton: "btn btn-secondary rounded-pill px-4",
    },
    buttonsStyling: false,
  }).then((result) => {
    if (result.isConfirmed) {
      transactions = [];
      stopEditMode();
      renderTransactions();
      showToast("success", "Semua data kas berhasil dibersihkan.");
    }
  });
};

// ========================================================
//  LAPORAN
// ========================================================

const buildReportFileName = () => {
  const tanggal = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `Laporan-Keuangan_${pad(tanggal.getDate())}-${pad(tanggal.getMonth() + 1)}-${tanggal.getFullYear()}_${pad(tanggal.getHours())}_${pad(tanggal.getMinutes())}`;
};

const reportCSS = `
  * { box-sizing: border-box; }
  html, body { background: #f8f9fa; }
  body { font-family: 'Excalifont', Arial; color: #212529; font-size: 13px; }

  .report-shell { max-width: 1000px; margin: 0 auto; }

  .report-table { width: 100%; border-collapse: collapse; }
  .report-table th, .report-table td { border: 1px solid #dee2e6; padding: 6px 8px; }
  .report-table thead th { background: #f1f3f5; white-space: nowrap; font-weight: 700; }
  .report-table tfoot td { background: #f8f9fa; font-weight: 700; }
  .report-table td, .report-table th { vertical-align: middle; }
  .report-table .desc-cell { word-break: break-word; overflow-wrap: anywhere; min-width: 180px; }

  /* ===== Gaya Buku Akuntansi ===== */
  .report-table td.num,
  .report-table th.num {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    text-align: right;
  }

  .report-table thead th {
    background: #e9ecef !important;
    border-bottom: 2px solid #495057 !important;
  }

  .report-table tfoot td {
    background: #f1f3f5 !important;
    border-top: 2px solid #495057 !important;
    border-bottom: 3px double #495057 !important;
  }

  .report-table .saldo-pos { color: #198754; }
  .report-table .saldo-neg { color: #dc3545; }

  .report-legend {
    font-size: 11px;
    color: #6c757d;
  }

  .date-filter .form-label { font-size: 11px; letter-spacing: .04em; text-transform: uppercase; }

  /* ===== TAMBAHAN: Notifikasi rentang tanggal ===== */
  .date-filter .alert {
      font-size: 12px;
      border-radius: 10px;
    }

    .range-toast {
      position: fixed;
      top: 18px;
      left: 50%;
      transform: translateX(-50%) translateY(-12px);
      z-index: 2147483001;
      background: #dc3545;
      color: #fff;
      padding: 10px 16px;
      border-radius: 50px;
      font-size: 13px;
      font-weight: 600;
      box-shadow: 0 8px 24px rgba(220, 53, 69, .4);
      display: inline-flex;
      align-items: center;
      gap: 8px;
      opacity: 0;
      pointer-events: none;
      transition: opacity .25s ease, transform .25s ease;
      white-space: nowrap;
    }
    .range-toast.show {
      opacity: 1;
      transform: translateX(-50%) translateY(0);
    }

  /* Beri ruang bawah supaya tombol FAB tidak menutupi baris terakhir tabel */
  body { padding-bottom: 92px; }

  .floating-print {
    position: fixed;
    right: 18px;
    right: max(18px, env(safe-area-inset-right, 0px) + 10px);
    bottom: 18px;
    bottom: max(18px, env(safe-area-inset-bottom, 0px) + 10px);
    z-index: 2147483000;              /* di atas semua elemen & toolbar */
    background: #198754;
    color: #fff;
    border: none;
    padding: 10px 18px;
    border-radius: 50px;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
    box-shadow: 0 6px 18px rgba(25, 135, 84, .35);
    display: inline-flex;
    align-items: center;
    gap: 8px;
    transition: transform .15s ease, background .15s ease;
  }
  .floating-print:hover { background: #157347; transform: translateY(-2px); }

   /* Tombol cetak saat nonaktif */
  .floating-print:disabled,
  .floating-print[disabled] {
    background: #adb5bd;
    cursor: not-allowed;
    opacity: .9;
    box-shadow: 0 6px 18px rgba(108, 117, 125, .25);
    transform: none;
  }
  .floating-print:disabled:hover { background: #adb5bd; transform: none; }

  /* Toast kecil saat mencoba cetak kosong */
  .print-blocked-msg {
    position: fixed;
    right: 18px;
    bottom: 78px;
    z-index: 2147483001;
    background: #dc3545;
    color: #fff;
    padding: 8px 14px;
    border-radius: 10px;
    font-size: 12px;
    font-weight: 600;
    box-shadow: 0 6px 18px rgba(220, 53, 69, .35);
    opacity: 0;
    pointer-events: none;
    transition: opacity .2s ease;
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .print-blocked-msg.show { opacity: 1; }

  @media (max-width: 575.98px) {
    .floating-print { padding: 9px 14px; font-size: 12px; }
    .range-toast {
      font-size: 12px;
      padding: 9px 14px;
      max-width: 90vw;
      white-space: normal;
      text-align: center;
    }
  }

  @media print {
    html, body { background: #fff !important; margin: 0; padding: 0; font-size: 12px; }
    body { padding-bottom: 0 !important; }
    @page { size: A4; margin: 12mm; }
    .no-print { display: none !important; }
    .report-shell { max-width: 100%; }
    .card { box-shadow: none !important; border: 1px solid #dee2e6 !important; }
    .report-table thead th,
    .report-table tfoot td,
    .text-success, .text-danger,
    [class*="bg-success-subtle"], [class*="bg-danger-subtle"], [class*="bg-primary-subtle"] {
      -webkit-print-color-adjust: exact; print-color-adjust: exact;
    }
  }
`;

const handlePreview = () => {
  if (transactions.length === 0) return showToast("error", "Belum ada data transaksi untuk di-preview!");

  const filename = buildReportFileName();
  const filenameJSON = JSON.stringify(filename);

  // Salinan data (hanya field yang diperlukan) — amount sudah berupa digit string
  const dataForPreview = [...transactions]
    .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp))
    .map((tx) => ({
      id: tx.id,
      type: tx.type,
      description: tx.description || "",
      amount: tx.amount,
      timestamp: tx.timestamp,
    }));

  // Default rentang = min..max dari timestamp data
  const pad2 = (n) => String(n).padStart(2, "0");
  const toISODate = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const times = dataForPreview.map((t) => new Date(t.timestamp).getTime()).filter((n) => Number.isFinite(n));
  const defaultFrom = times.length ? toISODate(new Date(Math.min(...times))) : toISODate(new Date());
  const defaultTo = times.length ? toISODate(new Date(Math.max(...times))) : toISODate(new Date());

  const dataJSON = JSON.stringify(dataForPreview);

  const content = `
    <!doctype html>
    <html lang="id">
    <head>
      <meta charset="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>${filename}</title>
      <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.9/dist/css/bootstrap.min.css" crossorigin="anonymous" />
      <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.13.2/font/bootstrap-icons.min.css">
      <link href="https://fonts.googleapis.com/css2?family=Cedarville+Cursive&display=swap" rel="stylesheet" />
      <style>${reportCSS}</style>
    </head>
    <body>
      <button class="floating-print no-print" type="button" title="Cetak">
        <i class="bi bi-printer-fill"></i> Cetak / Simpan PDF
      </button>

      <div class="print-blocked-msg no-print" id="print-blocked-msg">
        <i class="bi bi-exclamation-triangle-fill"></i>
        Tidak ada data transaksi untuk dicetak!
      </div>

      <!-- ===== TAMBAHAN: Toast rentang tanggal ===== -->
      <div class="range-toast no-print" id="range-toast">
        <i class="bi bi-exclamation-triangle-fill"></i>
        <span>Tanggal "Sampai" tidak boleh lebih awal dari "Dari"!</span>
      </div>

      <div class="report-shell container-fluid py-4 px-3 px-md-4">

        <!-- ==== TOOLBAR FILTER TANGGAL (tidak ikut tercetak) ==== -->
        <div class="card border-0 rounded-4 shadow-sm mb-3 no-print date-filter">
          <div class="card-body py-3">
            <div class="d-flex flex-wrap align-items-end gap-2">
              <div>
                <label for="date-from" class="form-label small text-muted mb-1 fw-semibold">Dari Tanggal</label>
                <input type="date" id="date-from" class="form-control form-control-sm" value="${defaultFrom}" />
              </div>
              <div>
                <label for="date-to" class="form-label small text-muted mb-1 fw-semibold">Sampai Tanggal</label>
                <input type="date" id="date-to" class="form-control form-control-sm" value="${defaultTo}" />
              </div>
              <div class="d-flex gap-1 flex-wrap ms-auto">
                <button type="button" class="btn btn-sm btn-outline-success rounded-pill px-3" data-range="today">
                  <i class="bi bi-calendar-day me-1"></i>Hari Ini
                </button>
                <button type="button" class="btn btn-sm btn-outline-success rounded-pill px-3" data-range="month">
                  <i class="bi bi-calendar-month me-1"></i>Bulan Ini
                </button>
                <button type="button" class="btn btn-sm btn-outline-secondary rounded-pill px-3" data-range="all" title="Tampilkan semua transaksi tanpa filter tanggal">
                  <i class="bi bi-arrow-counterclockwise me-1"></i>Semua
                </button>
              </div>
            </div>
            <!-- ===== TAMBAHAN: Alert rentang tanggal tidak valid ===== -->
            <div class="alert alert-danger py-2 px-3 mb-0 mt-3 d-none" id="date-range-alert" role="alert">
              <i class="bi bi-exclamation-triangle-fill me-1"></i>
              <strong>Rentang tanggal tidak valid.</strong> Tanggal "Sampai" tidak boleh lebih awal dari tanggal "Dari".
            </div>
          </div>
        </div>

        <!-- ==== HEADER ==== -->
        <div class="d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-2 mb-3">
          <div>
            <h1 class="h4 fw-bold mb-1"><i class="bi bi-wallet2 text-success me-2"></i>Laporan Keuangan</h1>
            <p class="text-muted small mb-0" id="report-subtitle">Catatan Kas Harian</p>
          </div>
          <span class="badge bg-success-subtle text-success-emphasis rounded-pill px-3 py-2" id="report-count">0 Transaksi</span>
        </div>

        <!-- ==== KARTU RINGKASAN ==== -->
        <div class="row justify-content-center g-2 mb-3">
          <div class="col-6 col-md-4">
            <div class="card border-0 rounded-4 shadow-sm h-100">
              <div class="card-body d-flex align-items-center gap-3 py-3">
                <div class="rounded-circle bg-success-subtle text-success d-flex align-items-center justify-content-center" style="width:40px;height:40px;">
                  <i class="bi bi-arrow-down-left"></i>
                </div>
                <div>
                  <div class="text-muted small">Total Pemasukan</div>
                  <div class="fw-bold text-success" id="sum-income">Rp 0</div>
                </div>
              </div>
            </div>
          </div>
          <div class="col-6 col-md-4">
            <div class="card border-0 rounded-4 shadow-sm h-100">
              <div class="card-body d-flex align-items-center gap-3 py-3">
                <div class="rounded-circle bg-danger-subtle text-danger d-flex align-items-center justify-content-center" style="width:40px;height:40px;">
                  <i class="bi bi-arrow-up-right"></i>
                </div>
                <div>
                  <div class="text-muted small">Total Pengeluaran</div>
                  <div class="fw-bold text-danger" id="sum-expense">Rp 0</div>
                </div>
              </div>
            </div>
          </div>
          <div class="col-6 col-md-4">
            <div class="card border-0 rounded-4 shadow-sm h-100">
              <div class="card-body d-flex align-items-center gap-3 py-3">
                <div class="rounded-circle bg-primary-subtle text-primary d-flex align-items-center justify-content-center" style="width:40px;height:40px;">
                  <i class="bi bi-cash-stack"></i>
                </div>
                <div>
                  <div class="text-muted small">Saldo Bersih</div>
                  <div class="fw-bold text-secondary" id="sum-balance">Rp 0</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- ==== TABEL (diisi via JS) ==== -->
        <div class="card border-0 rounded-4 shadow-sm overflow-hidden">
          <div class="table-responsive">
            <div class="px-3 py-2 border-top bg-light">
              <small class="report-legend">
                <i class="bi bi-info-circle me-1"></i>
                <b>Debit</b> = Uang Masuk &middot; <b>Kredit</b> = Uang Keluar
              </small>
            </div>
            <table class="table report-table table-bordered table-sm align-middle mb-0">
              <thead>
                <tr>
                  <th style="width:44px; text-align:center;">No</th>
                  <th style="width:160px;">Tanggal</th>
                  <th>Keterangan</th>
                  <th style="width:115px; class="num">Debit (Rp)</th>
                  <th style="width:115px; class="num">Kredit (Rp)</th>
                  <th style="width:130px; class="num">Saldo (Rp)</th>
                </tr>
              </thead>
              <tbody id="report-tbody"></tbody>
              <tfoot id="report-tfoot"></tfoot>
            </table>
          </div>
        </div>
      </div>

      <script>
        (function(){
          const DATA = ${dataJSON};
          const FILE_NAME = ${filenameJSON};

          const elFrom = document.getElementById('date-from');
          const elTo   = document.getElementById('date-to');
          const elTbody = document.getElementById('report-tbody');
          const elTfoot = document.getElementById('report-tfoot');
          const elCount = document.getElementById('report-count');
          const elIncome = document.getElementById('sum-income');
          const elExpense = document.getElementById('sum-expense');
          const elBalance = document.getElementById('sum-balance');
          const elSubtitle = document.getElementById('report-subtitle');
          const printBtn = document.querySelector('.floating-print');
          const printLabel = document.getElementById('print-label');
          const printIcon  = document.getElementById('print-icon');
          const printBlockedMsg = document.getElementById('print-blocked-msg');

          const dateRangeAlert = document.getElementById('date-range-alert');
          const rangeToast = document.getElementById('range-toast');
          let rangeToastTimer;
          const flashRangeToast = function () {
            if (!rangeToast) return;
            rangeToast.classList.add('show');
            clearTimeout(rangeToastTimer);
            rangeToastTimer = setTimeout(function () { rangeToast.classList.remove('show'); }, 2400);
          };

          const toBig = function(v){ try { return v == null || v === '' ? 0n : BigInt(v); } catch (e) { return 0n; } };
          const fmt = function(big){
            return new Intl.NumberFormat('id-ID', {
              style: 'currency', currency: 'IDR',
              minimumFractionDigits: 0, maximumFractionDigits: 0
            }).format(big);
          };
          const fmtDateLong = function(iso){
            const d = new Date(iso);
            return isNaN(d.getTime()) ? '' : d.toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' });
          };
          const esc = function(s){
            return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){
              return ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[c];
            });
          };

          const flashBlocked = function(){
            if (!printBlockedMsg) return;
            printBlockedMsg.classList.add('show');
            clearTimeout(printBlockedMsg._t);
            printBlockedMsg._t = setTimeout(function(){ printBlockedMsg.classList.remove('show'); }, 1800);
          };

          const setPrintEnabled = function(enabled, reason){
            if (!printBtn) return;
            printBtn.disabled = !enabled;
            printBtn.title = enabled ? 'Cetak / Simpan PDF' : (reason || 'Tidak ada data untuk dicetak');
            if (printLabel) printLabel.textContent = enabled ? 'Cetak / Simpan PDF' : 'Tidak Ada Data';
            if (printIcon)  printIcon.className  = enabled ? 'bi bi-printer-fill' : 'bi bi-slash-circle';
          };

          const getRange = function(){
            const f = elFrom.value, t = elTo.value;
            const start = f ? new Date(f + 'T00:00:00').getTime() : -Infinity;
            const end   = t ? new Date(t + 'T23:59:59.999').getTime() : Infinity;
            return { start: start, end: end };
          };

          const render = function(){
            const fromVal = elFrom.value;
            const toVal   = elTo.value;
            const invalidRange = fromVal && toVal && fromVal > toVal;

            if (dateRangeAlert) dateRangeAlert.classList.toggle('d-none', !invalidRange);

            if (invalidRange) {
              // Kosongkan ringkasan & tabel, nonaktifkan cetak
              elIncome.textContent  = fmt(0n);
              elExpense.textContent = fmt(0n);
              elBalance.textContent = fmt(0n);
              elBalance.className = 'fw-bold text-secondary';

              elCount.innerHTML = '<i class="bi bi-exclamation-triangle me-1"></i>Rentang Tidak Valid';

              elTbody.innerHTML =
                '<tr><td colspan="6" class="text-center text-danger py-4">' +
                '<i class="bi bi-exclamation-triangle-fill me-1"></i>' +
                'Rentang tanggal tidak valid. Mohon perbaiki tanggal "Dari" dan "Sampai".' +
                '</td></tr>';
              elTfoot.innerHTML = '';
              elSubtitle.innerHTML =
                'Periode tidak valid &middot; Dicetak: ' + fmtDateLong(new Date().toISOString());

              setPrintEnabled(false, 'Rentang tanggal tidak valid');
              return;
            }

            const range = getRange();
            const filtered = DATA.filter(function(tx){
              const time = new Date(tx.timestamp).getTime();
              return time >= range.start && time <= range.end;
            });

            let income = 0n, expense = 0n;
            filtered.forEach(function(tx){
              if (tx.type === 'income') income += toBig(tx.amount);
              else                      expense += toBig(tx.amount);
            });
            const balance = income - expense;

            elIncome.textContent  = fmt(income);
            elExpense.textContent = fmt(expense);
            elBalance.textContent = fmt(balance);
            elBalance.className = 'fw-bold ' + (balance < 0n ? 'text-danger' : balance > 0n ? 'text-success' : 'text-secondary');

            elCount.innerHTML = '<i class="bi bi-receipt me-1"></i>' + filtered.length + ' Transaksi';

            if (filtered.length === 0) {
              elTbody.innerHTML =
                '<tr><td colspan="6" class="text-center text-muted py-4">' +
                '<i class="bi bi-inbox me-1"></i>Tidak ada transaksi pada rentang tanggal ini.</td></tr>';
              elTfoot.innerHTML = '';
            } else {
              // Running balance (saldo berjalan) per baris
              let running = 0n;

              elTbody.innerHTML = filtered.map(function (tx, idx) {
                const amt   = toBig(tx.amount);
                const isInc = tx.type === 'income';

                if (isInc) running += amt;
                else       running -= amt;

                const saldoClass =
                  running < 0n ? 'saldo-neg' :
                  running > 0n ? 'saldo-pos' : '';

                return (
                  '<tr>' +
                    '<td style="text-align:center;">' + (idx + 1) + '</td>' +
                    '<td>' + fmtDateLong(tx.timestamp) + '</td>' +
                    '<td class="desc-cell">' + esc(tx.description || '(Tanpa Keterangan)') + '</td>' +
                    '<td class="num" style="color:#198754;">' +
                      (isInc ? fmt(amt) : '<span class="text-muted">-</span>') +
                    '</td>' +
                    '<td class="num" style="color:#dc3545;">' +
                      (!isInc ? fmt(amt) : '<span class="text-muted">-</span>') +
                    '</td>' +
                    '<td class="num fw-semibold ' + saldoClass + '">' +
                      fmt(running) +
                    '</td>' +
                  '</tr>'
                );
              }).join('');

              // Footer: Total Debit, Total Kredit, Saldo Akhir
              const balColor = balance < 0n ? '#dc3545' : '#198754';
              elTfoot.innerHTML =
                '<tr>' +
                  '<td colspan="3" class="text-end fw-bold">TOTAL</td>' +
                  '<td class="num text-end fw-bold" style="color:#198754;">' + fmt(income)  + '</td>' +
                  '<td class="num text-end fw-bold" style="color:#dc3545;">' + fmt(expense) + '</td>' +
                  '<td class="num text-end fw-bold" style="color:' + balColor + ';">' + fmt(balance) + '</td>' +
                '</tr>';
            }

            // Subtitle periode
            let period = 'Catatan Kas Harian';
            const txTimes = DATA
              .map(function (tx) { return new Date(tx.timestamp).getTime(); })
              .filter(Number.isFinite);
            const firstTxDate = txTimes.length ? new Date(Math.min.apply(null, txTimes)) : null;
            const lastTxDate  = txTimes.length ? new Date(Math.max.apply(null, txTimes)) : null;

            if (elFrom.value || elTo.value) {
              const fromText = elFrom.value
                ? new Date(elFrom.value + 'T00:00:00').toLocaleDateString('id-ID', { dateStyle: 'long' })
                : firstTxDate
                  ? firstTxDate.toLocaleDateString('id-ID', { dateStyle: 'long' })
                  : '-';
              const toText = elTo.value
                ? new Date(elTo.value + 'T00:00:00').toLocaleDateString('id-ID', { dateStyle: 'long' })
                : lastTxDate
                  ? lastTxDate.toLocaleDateString('id-ID', { dateStyle: 'long' })
                  : '-';
              period = 'Periode: ' + fromText + ' &middot; ' + toText;
            }
            elSubtitle.innerHTML = period + ' &middot; Dicetak: ' + fmtDateLong(new Date().toISOString());

            // === Kunci/buka tombol cetak sesuai hasil filter ===
            const empty = filtered.length === 0;
            setPrintEnabled(!empty, empty ? 'Tidak ada transaksi pada rentang tanggal ini' : '');
          };

          const onDateChange = function () {
            if (elFrom.value && elTo.value && elFrom.value > elTo.value) {
              flashRangeToast();
            }
            render();
          };
          elFrom.addEventListener('change', onDateChange);
          elTo.addEventListener('change', onDateChange);

          document.querySelectorAll('[data-range]').forEach(function(btn){
            btn.addEventListener('click', function(){
              const range = btn.dataset.range;
              const pad = function(n){ return String(n).padStart(2, '0'); };
              const toISO = function(d){ return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };

              if (range === 'today') {
                const today = new Date();
                elFrom.value = toISO(today);
                elTo.value   = toISO(today);
              } else if (range === 'month') {
                const now = new Date();
                elFrom.value = toISO(new Date(now.getFullYear(), now.getMonth(), 1));
                elTo.value   = toISO(new Date(now.getFullYear(), now.getMonth() + 1, 0));
              } else {
                  // "Semua": isi input dengan tanggal transaksi pertama & terakhir
                  const allTimes = DATA
                    .map(function (tx) { return new Date(tx.timestamp).getTime(); })
                    .filter(Number.isFinite);

                  if (allTimes.length) {
                    elFrom.value = toISO(new Date(Math.min.apply(null, allTimes)));
                    elTo.value   = toISO(new Date(Math.max.apply(null, allTimes)));
                  } else {
                    elFrom.value = '';
                    elTo.value   = '';
                  }
                }
              render();
            });
          });

          // ==== HANDLER CETAK ====
          if (printBtn) {
            printBtn.addEventListener('click', function(){
              if (printBtn.disabled) { flashBlocked(); return; }
              document.title = FILE_NAME;
              window.print();
            });
          }

          let titleBefore = document.title;
          window.addEventListener('beforeprint', function(){ titleBefore = document.title; document.title = FILE_NAME; });
          window.addEventListener('afterprint', function(){ document.title = titleBefore || FILE_NAME; });

          window.addEventListener('keydown', function(e){
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
              if (printBtn && printBtn.disabled) {
                e.preventDefault();
                flashBlocked();
                return;
              }
              document.title = FILE_NAME;
            }
          });

          // Render awal
          render();
        })();
      <\/script>
    </body>
    </html>
  `;

  const isLaptopUp = window.matchMedia("(min-width: 769px)").matches;

  let win;
  if (isLaptopUp) {
    const w = Math.min(window.innerWidth - 40, 900);
    // 1920 - 150 = 1770, 900
    const h = Math.min(window.innerHeight - 80, 1100);
    const left = Math.max(0, Math.round((window.screen.width - w) / 2));
    const top = Math.max(0, Math.round((window.screen.height - h) / 2));
    const features = [
      `width=${Math.max(w, 360)}`,
      `height=${Math.max(h, 480)}`,
      `left=${left}`,
      `top=${top}`,
      `scrollbars=yes`,
      `resizable=yes`,
      `toolbar=no`,
      `menubar=yes`,
      `location=no`,
      `status=no`,
    ].join(",");
    win = window.open("", "_blank", features);
  } else {
    win = window.open("", "_blank");
  }

  if (!win) return showToast("error", "Gagal membuka preview. Izinkan popup di browser.");
  win.document.open();
  win.document.write(content);
  win.document.close();
  win.focus();
};

previewPrintButton.addEventListener("click", handlePreview);

const handleInfo = () => {
  Swal.fire({
    title: '<i class="fas fa-circle-info text-success me-2"></i>Panduan Penggunaan',
    html: `
      <div class="text-start small" style="line-height: 1.7;">
        <p class="mb-2 fw-bold text-success">📝 Mencatat Transaksi</p>
        <ol class="ps-3 mb-3">
          <li>Isi kolom <b>Keterangan</b> transaksi.</li>
          <li>Masukkan <b>Nominal</b> uang.</li>
          <li>Pilih tipe <b>In</b> (pemasukan) atau <b>Out</b> (pengeluaran).</li>
          <li>Klik tombol <b>Catat Transaksi</b>.</li>
        </ol>

        <p class="mb-2 fw-bold text-success">✏️ Mengubah &amp; Menghapus</p>
        <ul class="ps-3 mb-3">
          <li>Klik ikon <i class="fas fa-pen-to-square text-primary"></i> untuk mengubah transaksi.</li>
          <li>Klik ikon <i class="fas fa-trash-can text-danger"></i> untuk menghapus transaksi.</li>
        </ul>

        <p class="mb-2 fw-bold text-success">🔍 Menyaring &amp; Mencari</p>
        <ul class="ps-3 mb-3">
          <li>Ketik pada kolom <b>pencarian</b> untuk mencari transaksi.</li>
          <li>Gunakan tombol <b>Semua / Masuk / Keluar</b> untuk menyaring data.</li>
        </ul>

        <p class="mb-2 fw-bold text-success">🖨️ Mencetak &amp; Mengatur Ulang</p>
        <ul class="ps-3 mb-3">
          <li>Klik <i class="bi bi-printer-fill"></i> untuk melihat laporan dan mencetaknya.</li>
          <li>Klik <i class="bi bi-file-earmark-excel-fill"></i> untuk mengekspor data ke format Excel.</li>
          <li>Klik <i class="fas fa-rotate-right"></i> untuk menghapus seluruh data.</li>
        </ul>

        <p class="mb-2 fw-bold text-success">📲 Memasang Aplikasi</p>
        <ul class="ps-3 mb-2">
          <li><b>Android:</b> buka menu <b>⋮</b> pada peramban, lalu pilih <b>Install app</b> atau <b>Tambahkan ke layar utama</b>.</li>
          <li><b>iPhone:</b> tekan tombol <b>Bagikan</b>, lalu pilih <b>Tambahkan ke Layar Utama</b>.</li>
          <li><b>Komputer:</b> klik ikon <b>Install</b> pada bilah alamat, atau buka menu <b>⋮</b> lalu pilih <b>Install Buku Keuangan</b>.</li>
        </ul>
        <p class="text-muted mb-3" style="font-size: 0.75rem;">
          Setelah dipasang, aplikasi dapat dibuka langsung dari layar utama sebagaimana aplikasi pada umumnya.
        </p>

        <p class="mb-2 fw-bold text-success">📴 Penggunaan Tanpa Koneksi Internet</p>
        <ul class="ps-3 mb-2">
          <li>Buka aplikasi minimal <b>satu kali</b> saat terhubung internet agar seluruh tampilan tersimpan di perangkat.</li>
          <li>Setelah itu, aplikasi dapat dibuka dan digunakan <b>tanpa koneksi internet</b>.</li>
          <li>Seluruh catatan transaksi tersimpan otomatis di perangkat, sehingga tetap aman saat offline.</li>
          <li>Pratinjau laporan dan pencetakan tetap dapat dilakukan sebagaimana biasa.</li>
        </ul>
        <p class="text-muted mb-3" style="font-size: 0.75rem;">
          Apabila aplikasi belum pernah dibuka saat terhubung internet, penggunaan tanpa koneksi belum dapat dilakukan.
        </p>

        <div class="alert alert-success py-2 px-3 mt-3 mb-0 small border-0" style="border-radius: 10px;">
          <i class="fas fa-shield-halved me-1"></i>
          Seluruh data tersimpan otomatis dan aman di perangkat Anda.
        </div>
      </div>
    `,
    icon: "info",
    confirmButtonText: '<i class="fas fa-check me-1"></i> Mengerti',
    customClass: {
      popup: "rounded-4 shadow-lg",
      confirmButton: "btn btn-gradient-emerald rounded-pill px-4",
    },
    buttonsStyling: false,
    width: "520px",
    allowOutsideClick: false,
    allowEscapeKey: false,
  });
};

infoButton.addEventListener("click", handleInfo);

// ========================================================
//  EVENTS
// ========================================================
transactionForm.addEventListener("submit", handleFormSubmit);

transactionList.addEventListener("click", (e) => {
  const editButton = e.target.closest(".edit-btn");
  const deleteButton = e.target.closest(".delete-btn");
  const itemWrapper = e.target.closest(".transaction-item-wrapper");
  if (!itemWrapper) return;
  const id = parseInt(itemWrapper.dataset.id);
  if (editButton) startEditMode(id);
  else if (deleteButton) handleDelete(id);
});

resetButton.addEventListener("click", handleReset);
cancelEditButton.addEventListener("click", stopEditMode);

filterButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    filterButtons.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    currentFilter = btn.dataset.filter;
    renderTransactions();
  });
});

if (searchInput) {
  searchInput.addEventListener("input", (e) => {
    currentSearchQuery = e.target.value;
    renderTransactions();
  });
}
const tahunterbit = document.getElementById("copyright-year");
if (tahunterbit) {
  const tahunSekarang = new Date().getFullYear();
  tahunterbit.textContent = tahunSekarang;
}

// ========================================================
//  EKSPOR EXCEL (khusus tabel buku kas)
// ========================================================

const buildExcelFileName = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `Buku-Kas_${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}_${pad(d.getHours())}${pad(d.getMinutes())}.xlsx`;
};

const handleExportExcel = () => {
  if (typeof XLSX === "undefined") {
    return showToast("error", "Library Excel belum termuat. Coba muat ulang halaman.");
  }

  if (transactions.length === 0) {
    return showToast("error", "Belum ada data transaksi untuk diunduh!");
  }

  // Urut kronologis untuk saldo berjalan
  const sorted = [...transactions].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

  let running = 0n;
  let totalDebit = 0n;
  let totalKredit = 0n;

  // Body rows (array of arrays)
  const bodyRows = sorted.map((tx, idx) => {
    const amt = digitsToBigInt(tx.amount);
    const isInc = tx.type === "income";

    if (isInc) {
      running += amt;
      totalDebit += amt;
    } else {
      running -= amt;
      totalKredit += amt;
    }

    return [idx + 1, formatDateTime(tx.timestamp, false), tx.description || "(Tanpa Keterangan)", isInc ? Number(amt) : "", !isInc ? Number(amt) : "", Number(running)];
  });

  // Rentang periode
  const firstDate = new Date(sorted[0].timestamp);
  const lastDate = new Date(sorted[sorted.length - 1].timestamp);
  const fmtDate = (d) => d.toLocaleDateString("id-ID", { dateStyle: "long" });
  const periodText = `Periode: ${fmtDate(firstDate)} s.d. ${fmtDate(lastDate)}`;
  const printedText = `Dicetak: ${formatDateTime(new Date().toISOString(), false)}`;

  // Baris-baris judul
  const titleRow = ["BUKU KAS", "", "", "", "", ""];
  const subtitleRow = [`${periodText}  ·  ${printedText}`, "", "", "", "", ""];
  const emptyRow = ["", "", "", "", "", ""];
  const headerRow = ["No", "Tanggal", "Keterangan", "Debit (Rp)", "Kredit (Rp)", "Saldo (Rp)"];
  const totalRow = ["", "", "TOTAL", Number(totalDebit), Number(totalKredit), Number(running)];

  const allRows = [titleRow, subtitleRow, emptyRow, headerRow, ...bodyRows, totalRow];

  const ws = XLSX.utils.aoa_to_sheet(allRows);

  // Lebar kolom
  ws["!cols"] = [
    { wch: 5 }, // No
    { wch: 24 }, // Tanggal
    { wch: 38 }, // Keterangan
    { wch: 16 }, // Debit
    { wch: 16 }, // Kredit
    { wch: 18 }, // Saldo
  ];

  // Tinggi baris (judul lebih tinggi agar terlihat megah)
  ws["!rows"] = [
    { hpt: 32 }, // baris 1: judul
    { hpt: 18 }, // baris 2: subjudul
    { hpt: 8 }, // baris 3: spacer
    { hpt: 22 }, // baris 4: header
  ];

  // ==== MERGE CELL UNTUK JUDUL & SUBJUDUL ====
  ws["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 5 } }, // A1:F1 (judul)
    { s: { r: 1, c: 0 }, e: { r: 1, c: 5 } }, // A2:F2 (subjudul)
  ];

  const range = XLSX.utils.decode_range(ws["!ref"]);
  const headerRowIdx = 3; // baris 4 (0-indexed)
  const totalRowIdx = range.e.r; // baris terakhir

  const thin = { style: "thin", color: { rgb: "9CA3AF" } };
  const medium = { style: "medium", color: { rgb: "374151" } };
  const double = { style: "double", color: { rgb: "374151" } };

  // ==== STYLE UNTUK AREA TABEL (header → total) ====
  for (let R = headerRowIdx; R <= totalRowIdx; R++) {
    for (let C = 0; C <= 5; C++) {
      const addr = XLSX.utils.encode_cell({ r: R, c: C });
      let cell = ws[addr];
      if (!cell) {
        cell = { t: "s", v: "" };
        ws[addr] = cell;
      }

      const isHeader = R === headerRowIdx;
      const isTotal = R === totalRowIdx;
      const isNumCol = C >= 3;

      const border = {
        top: isHeader ? medium : isTotal ? medium : thin,
        bottom: isTotal ? double : thin,
        left: C === 0 ? medium : thin,
        right: C === 5 ? medium : thin,
      };

      const style = {
        border,
        alignment: {
          vertical: "center",
          horizontal: isHeader || C === 0 ? "center" : isNumCol ? "right" : "left",
          wrapText: true,
        },
      };

      if (isHeader) {
        style.font = { bold: true, color: { rgb: "FFFFFF" } };
        style.fill = { fgColor: { rgb: "065F46" } };
      }

      if (isTotal) {
        style.font = { bold: true };
        style.fill = { fgColor: { rgb: "F1F5F9" } };
      }

      if (isNumCol && typeof cell.v === "number") {
        cell.z = "#,##0";
      }

      cell.s = style;
    }
  }

  // ==== STYLE UNTUK JUDUL (A1) ====
  const titleCell = ws["A1"];
  if (titleCell) {
    titleCell.s = {
      font: { bold: true, size: 18, color: { rgb: "065F46" } },
      alignment: { horizontal: "center", vertical: "center" },
    };
  }

  // ==== STYLE UNTUK SUBJUDUL (A2) ====
  const subtitleCell = ws["A2"];
  if (subtitleCell) {
    subtitleCell.s = {
      font: { italic: false, size: 10, color: { rgb: "6B7280" } },
      alignment: { horizontal: "center", vertical: "center" },
    };
  }

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Buku Kas");
  XLSX.writeFile(wb, buildExcelFileName());

  showToast("success", "File Excel berhasil diunduh!");
};

// Daftarkan event listener tombol
const downloadExcelButton = document.getElementById("download-excel");
if (downloadExcelButton) {
  downloadExcelButton.addEventListener("click", handleExportExcel);
}
// ========================================================
//  INIT
// ========================================================
renderTransactions();
renderAmountInput();

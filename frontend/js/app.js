// Sharna Healthcare — Main Application Controller (Cleanly Sectioned)

(function () {
    const Storage = window.SharnaStorage;
    const Api = window.SharnaApi;
    const Charts = window.SharnaCharts;
    const Chatbot = window.SharnaChatbot;
    const LocationSvc = window.SharnaLocation;

    function refreshIcons() {
        if (window.lucide) {
            try { window.lucide.createIcons(); } catch {}
        }
    }

    const SAMPLE_LAB_PROFILES = {
        low: { Pregnancies: 1, Glucose: 88, BloodPressure: 68, SkinThickness: 20, Insulin: 75, BMI: 22.4, DiabetesPedigreeFunction: 0.245, Age: 26 },
        moderate: { Pregnancies: 3, Glucose: 124, BloodPressure: 82, SkinThickness: 29, Insulin: 130, BMI: 28.6, DiabetesPedigreeFunction: 0.52, Age: 39 },
        high: { Pregnancies: 6, Glucose: 168, BloodPressure: 88, SkinThickness: 38, Insulin: 210, BMI: 36.2, DiabetesPedigreeFunction: 0.895, Age: 52 }
    };

    const LIFESTYLE_SAMPLES = {
        low: { age: 28, sex: "female", height: 165, weight: 60, waist: "normal", family: "none", sugary: "rarely", active: true, produce: true, bp: false, gestational: false, symptoms: [] },
        moderate: { age: 44, sex: "male", height: 175, weight: 86, waist: "moderate", family: "second_degree", sugary: "sometimes", active: false, produce: true, bp: false, gestational: false, symptoms: ["Unexplained fatigue"] },
        high: { age: 54, sex: "female", height: 162, weight: 88, waist: "high", family: "first_degree", sugary: "daily", active: false, produce: false, bp: true, gestational: true, symptoms: ["Frequent urination", "Excessive thirst", "Unexplained fatigue"] }
    };

    const SECTION_TITLES = {
        dashboard: { title: "Health Dashboard", subtitle: "Overview of your diabetes screenings, risk trends, and quick actions" },
        "take-test": { title: "Take Diabetes Screening Test", subtitle: "Choose simple lifestyle questions (no lab needed) or enter lab report numbers" },
        results: { title: "Test Results", subtitle: "Detailed breakdown of your risk score, factors, and care plan" },
        reports: { title: "My Health Reports", subtitle: "Download or print clean summaries from your saved screenings" },
        history: { title: "Screening History & Trends", subtitle: "Review, filter, and compare all your previous assessments" },
        hospitals: { title: "Nearby Hospitals (Up to 100 km)", subtitle: "Use live GPS or city search to find hospitals, addresses, and timings" },
        doctors: { title: "Contact Doctors & Specialists", subtitle: "Find nearby clinics/doctors and prepare your visit summary" },
        guide: { title: "Clinical Health Guide & Dataset", subtitle: "Standard diabetes ranges and machine learning dataset overview" }
    };

    let lastPatientData = null;
    let lastPrediction = null;
    let datasetStatsLoaded = false;
    let cachedDatasetStats = null;
    let currentHospitalCoords = null;
    let cachedHospitals = [];
    let currentDoctorCoords = null;
    let cachedDoctors = [];

    // =========================================================================
    // 1. NAVIGATION & SIDEBAR SHELL
    // =========================================================================
    function toggleMobileSidebar(forceOpen) {
        const sidebar = document.getElementById("app-sidebar");
        const backdrop = document.getElementById("sidebar-backdrop");
        if (!sidebar || !backdrop) return;
        const shouldOpen = typeof forceOpen === "boolean" ? forceOpen : sidebar.classList.contains("-translate-x-full");
        if (shouldOpen) {
            sidebar.classList.remove("-translate-x-full");
            backdrop.classList.remove("hidden");
        } else {
            sidebar.classList.add("-translate-x-full");
            backdrop.classList.add("hidden");
        }
    }

    function switchSection(sectionId) {
        if (!SECTION_TITLES[sectionId]) sectionId = "dashboard";

        document.querySelectorAll(".app-section").forEach(sec => sec.classList.add("hidden"));
        document.getElementById(`section-${sectionId}`)?.classList.remove("hidden");

        document.querySelectorAll(".sidebar-nav-btn").forEach(btn => {
            const active = btn.dataset.section === sectionId;
            btn.className = active
                ? "sidebar-nav-btn w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-semibold bg-[#1b2a4a] text-white shadow-sm transition"
                : "sidebar-nav-btn w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium text-[#475467] dark:text-[#b7c9d4] hover:bg-[#edf5f6] dark:hover:bg-[#162434] hover:text-[#101828] dark:hover:text-white transition";
        });

        const meta = SECTION_TITLES[sectionId];
        document.getElementById("topbar-page-title").textContent = meta.title;
        document.getElementById("topbar-page-subtitle").textContent = meta.subtitle;

        toggleMobileSidebar(false);
        window.scrollTo({ top: 0, behavior: "smooth" });

        if (sectionId === "dashboard") renderDashboard();
        if (sectionId === "results" && lastPrediction?.feature_importances) {
            Charts.renderFeatureImportance(lastPrediction.feature_importances);
        }
        if (sectionId === "history") renderHistorySection();
        if (sectionId === "reports") renderReportsSection();
        if (sectionId === "doctors") {
            renderDoctorVisitPrep();
            setTimeout(() => window.dispatchEvent(new Event("resize")), 120);
        }
        if (sectionId === "hospitals") {
            setTimeout(() => window.dispatchEvent(new Event("resize")), 120);
        }
        if (sectionId === "guide") {
            if (!datasetStatsLoaded) loadDatasetStats();
            else if (cachedDatasetStats) Charts.renderDatasetStats(cachedDatasetStats);
        }
    }

    // =========================================================================
    // 2. DASHBOARD OVERVIEW
    // =========================================================================
    function renderDashboard() {
        const allHistory = Storage.getHistory();
        const badge = document.getElementById("sidebar-history-badge");
        if (badge) badge.textContent = String(allHistory.length);

        const totalEl = document.getElementById("home-total-count");
        const latestTierEl = document.getElementById("home-latest-tier");
        const latestProbEl = document.getElementById("home-latest-prob");
        const avgEl = document.getElementById("home-avg-risk");
        const recentWrap = document.getElementById("home-recent-list");

        if (totalEl) totalEl.textContent = String(allHistory.length);

        if (allHistory.length) {
            const latest = allHistory[0];
            const latestProb = (latest.prediction.confidence_scores?.Diabetic || 0) * 100;
            const probs = allHistory.map(e => (e.prediction.confidence_scores?.Diabetic || 0) * 100);
            const avg = probs.reduce((a, b) => a + b, 0) / probs.length;

            if (latestTierEl) latestTierEl.textContent = latest.prediction.risk_tier || "—";
            if (latestProbEl) latestProbEl.textContent = `${latestProb.toFixed(1)}% estimated risk`;
            if (avgEl) avgEl.textContent = `${avg.toFixed(1)}%`;

            if (recentWrap) {
                recentWrap.innerHTML = "";
                allHistory.slice(0, 4).forEach(entry => {
                    const prob = (entry.prediction.confidence_scores.Diabetic * 100).toFixed(1);
                    const isDiabetic = entry.prediction.prediction_label === "Diabetic";
                    const item = document.createElement("div");
                    item.className = "p-3.5 rounded-xl border border-[#dce9eb] dark:border-[#1f3347] bg-[#f5fafa] dark:bg-[#162434]/60 flex items-center justify-between gap-3";
                    item.innerHTML = `
                        <div>
                            <div class="flex items-center gap-2">
                                <span class="px-2 py-0.5 rounded-full text-[11px] font-bold ${isDiabetic ? "bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300" : "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300"}">
                                    ${Storage.escapeHtml(entry.prediction.risk_tier)} (${prob}%)
                                </span>
                                <span class="text-xs text-[#475467] dark:text-[#94a3b8]">${Storage.escapeHtml(entry.timestamp)}</span>
                            </div>
                            <p class="text-xs text-[#475467] dark:text-[#b7c9d4] mt-1">
                                ${entry.prediction.screening_mode === "lifestyle_no_lab" ? "Simple Lifestyle Check" : "Lab Report Analysis"}
                            </p>
                        </div>
                        <button class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-[#101b27] border border-[#dce9eb] dark:border-[#1f3347] text-[#0e7c86] dark:text-[#5eead4] hover:opacity-90">
                            Open
                        </button>
                    `;
                    item.querySelector("button").addEventListener("click", () => loadEntryIntoResults(entry));
                    recentWrap.appendChild(item);
                });
            }
        } else {
            if (latestTierEl) latestTierEl.textContent = "No Test Yet";
            if (latestProbEl) latestProbEl.textContent = "Take a 2-minute screening";
            if (avgEl) avgEl.textContent = "—";
            if (recentWrap) {
                recentWrap.innerHTML = `<p class="text-sm text-[#475467] dark:text-[#94a3b8] py-6 text-center">No screenings completed yet. Click <strong>Take Test</strong> to get started.</p>`;
            }
        }

        Charts.renderHistoryTrend(allHistory, "dashboard-mini-trend");
    }

    // =========================================================================
    // 3. TAKE TEST (DUAL MODE: LIFESTYLE NO-LAB & CLINICAL LAB)
    // =========================================================================
    function switchScreeningMode(mode) {
        const lsForm = document.getElementById("lifestyle-form");
        const labForm = document.getElementById("prediction-form");
        const btnLs = document.getElementById("mode-btn-lifestyle");
        const btnLab = document.getElementById("mode-btn-lab");

        const activeCls = "py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold bg-[#1b2a4a] text-white shadow-sm transition flex items-center justify-center gap-2";
        const idleCls = "py-2.5 px-4 rounded-xl text-xs sm:text-sm font-semibold text-[#475467] dark:text-[#b7c9d4] hover:text-[#101828] dark:hover:text-white transition flex items-center justify-center gap-2";

        if (mode === "lifestyle") {
            lsForm.classList.remove("hidden");
            labForm.classList.add("hidden");
            btnLs.className = activeCls;
            btnLab.className = idleCls;
        } else {
            labForm.classList.remove("hidden");
            lsForm.classList.add("hidden");
            btnLab.className = activeCls;
            btnLs.className = idleCls;
        }
    }

    function computeLifestyleBmi() {
        const h = parseFloat(document.getElementById("ls-height")?.value);
        const w = parseFloat(document.getElementById("ls-weight")?.value);
        const pill = document.getElementById("ls-bmi-pill");
        if (h > 0 && w > 0) {
            const bmi = Number((w / Math.pow(h / 100, 2)).toFixed(1));
            if (pill) pill.textContent = `BMI: ${bmi}`;
            return bmi;
        }
        if (pill) pill.textContent = "BMI: —";
        return 24.0;
    }

    function applyLifestyleSample(key) {
        const s = LIFESTYLE_SAMPLES[key];
        if (!s) return;
        document.getElementById("ls-age").value = s.age;
        document.getElementById("ls-sex").value = s.sex;
        document.getElementById("ls-height").value = s.height;
        document.getElementById("ls-weight").value = s.weight;
        document.getElementById("ls-waist").value = s.waist;
        document.getElementById("ls-family").value = s.family;
        document.getElementById("ls-sugary").value = s.sugary;
        document.getElementById("ls-active").checked = s.active;
        document.getElementById("ls-produce").checked = s.produce;
        document.getElementById("ls-bp").checked = s.bp;
        document.getElementById("ls-gestational").checked = s.gestational;
        document.getElementById("ls-gestational-row").classList.toggle("hidden", s.sex !== "female");
        document.querySelectorAll(".ls-symptom").forEach(cb => { cb.checked = s.symptoms.includes(cb.value); });
        computeLifestyleBmi();
    }

    function updateLiveBadge(metric, val) {
        const badge = document.getElementById(`live-badge-${metric}`);
        if (!badge) return;
        if (Number.isNaN(val)) {
            badge.textContent = "—";
            badge.className = "px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300";
            return;
        }
        let status = "Normal";
        let cls = "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300";
        if (metric === "Glucose") {
            if (val >= 140) { status = "High"; cls = "bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300"; }
            else if (val >= 100) { status = "Borderline"; cls = "bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300"; }
        } else if (metric === "BMI") {
            if (val >= 30) { status = "High"; cls = "bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300"; }
            else if (val >= 25) { status = "Overweight"; cls = "bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300"; }
        } else if (metric === "BloodPressure") {
            if (val >= 90) { status = "High"; cls = "bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300"; }
            else if (val >= 80) { status = "Elevated"; cls = "bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300"; }
        }
        badge.textContent = status;
        badge.className = `px-1.5 py-0.5 rounded text-[10px] font-semibold ${cls}`;
    }

    function bindSliderAndInput(inputId, sliderId, metricName) {
        const input = document.getElementById(inputId);
        const slider = document.getElementById(sliderId);
        if (!input || !slider) return;
        slider.addEventListener("input", () => {
            input.value = slider.value;
            updateLiveBadge(metricName, parseFloat(slider.value));
        });
        input.addEventListener("input", () => {
            const v = parseFloat(input.value);
            if (!Number.isNaN(v)) slider.value = v;
            updateLiveBadge(metricName, v);
        });
    }

    function fillLabForm(values) {
        const form = document.getElementById("prediction-form");
        if (!form) return;
        Object.entries(values).forEach(([key, val]) => {
            const input = form.elements.namedItem(key);
            if (input) input.value = val;
        });
        if (values.Glucose !== undefined) {
            document.getElementById("glucose-slider").value = values.Glucose;
            updateLiveBadge("Glucose", values.Glucose);
        }
        if (values.BMI !== undefined) {
            document.getElementById("bmi-slider").value = values.BMI;
            updateLiveBadge("BMI", values.BMI);
        }
        if (values.BloodPressure !== undefined) {
            document.getElementById("bp-slider").value = values.BloodPressure;
            updateLiveBadge("BloodPressure", values.BloodPressure);
        }
    }

    // =========================================================================
    // 4. TEST RESULTS VIEW
    // =========================================================================
    function getStatusBadgeStyle(status) {
        if (status === "High") return "bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800";
        if (status === "Borderline" || status === "Elevated") return "bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800";
        return "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800";
    }

    function renderTestResults(data) {
        document.getElementById("result-empty-state").classList.add("hidden");
        document.getElementById("result-container").classList.remove("hidden");

        const diabeticProb = data.confidence_scores.Diabetic * 100;
        const nonDiabeticProb = data.confidence_scores["Non-Diabetic"] * 100;
        const isDiabetic = data.prediction_label === "Diabetic";
        const tier = data.risk_tier || (isDiabetic ? "High" : "Low");

        const circle = document.getElementById("gauge-circle");
        const offset = 314.16 - (314.16 * Math.min(100, Math.max(0, diabeticProb))) / 100;
        circle.style.strokeDashoffset = offset.toFixed(2);
        circle.style.stroke = diabeticProb >= 50 ? "#e11d48" : diabeticProb >= 25 ? "#d97706" : "#0e7c86";
        document.getElementById("gauge-percent").textContent = `${diabeticProb.toFixed(1)}%`;

        document.getElementById("bar-non-diabetic").style.width = `${nonDiabeticProb.toFixed(1)}%`;
        document.getElementById("bar-diabetic").style.width = `${diabeticProb.toFixed(1)}%`;
        document.getElementById("label-non-diabetic").textContent = `Lower Risk: ${nonDiabeticProb.toFixed(1)}%`;
        document.getElementById("label-diabetic").textContent = `Elevated Risk: ${diabeticProb.toFixed(1)}%`;

        const outcomeBadge = document.getElementById("outcome-badge");
        outcomeBadge.textContent = data.screening_mode === "lifestyle_no_lab"
            ? (isDiabetic ? "Elevated Screening Risk" : "Lower Screening Risk")
            : data.prediction_label;
        outcomeBadge.className = isDiabetic
            ? "px-3 py-1 rounded-full text-xs font-bold bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300"
            : "px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300";

        const tierBadge = document.getElementById("risk-tier-badge");
        tierBadge.textContent = `${tier} Risk Level`;
        tierBadge.className = `px-3 py-1 rounded-full text-xs font-semibold border ${getStatusBadgeStyle(
            tier === "Very High" || tier === "High" ? "High" : tier === "Moderate" ? "Borderline" : "Normal"
        )}`;

        const lsBadge = document.getElementById("lifestyle-points-badge");
        if (data.lifestyle_score !== undefined) {
            lsBadge.textContent = `Lifestyle Score: ${data.lifestyle_score} / ${data.max_lifestyle_score} pts`;
            lsBadge.classList.remove("hidden");
        } else {
            lsBadge.classList.add("hidden");
        }

        document.getElementById("result-headline").textContent = isDiabetic
            ? "Higher Risk — Medical Checkup Recommended"
            : "Lower Risk — Keep Healthy Habits";
        document.getElementById("result-subtext").textContent = data.screening_mode === "lifestyle_no_lab"
            ? "Based on your lifestyle & symptom answers. Only a blood test (like HbA1c or fasting glucose) from a clinic can confirm diabetes."
            : (isDiabetic
                ? "Your lab numbers show elevated diabetes risk. Please share this report with a doctor for medical advice."
                : "Your lab numbers currently fall in a lower-risk profile. Maintain regular checkups and healthy habits.");

        const priorityOrder = { High: 0, Borderline: 1, Elevated: 1, Normal: 2 };
        const sortedFeatures = [...(data.feature_analysis || [])].sort(
            (a, b) => (priorityOrder[a.status] ?? 3) - (priorityOrder[b.status] ?? 3)
        );

        const grid = document.getElementById("feature-analysis-grid");
        grid.innerHTML = "";
        sortedFeatures.forEach(item => {
            const card = document.createElement("div");
            card.className = "p-4 rounded-xl border border-[#dce9eb] dark:border-[#1f3347] bg-[#f5fafa] dark:bg-[#162434]/60";
            card.innerHTML = `
                <div class="flex items-center justify-between gap-2 mb-1">
                    <span class="text-xs font-bold text-[#101828] dark:text-slate-200">${Storage.escapeHtml(item.feature)}</span>
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${getStatusBadgeStyle(item.status)}">${Storage.escapeHtml(item.status)}</span>
                </div>
                <p class="text-sm font-extrabold text-[#101828] dark:text-white tabular-nums">${Storage.escapeHtml(String(item.value))} <span class="text-xs font-normal text-[#475467] dark:text-[#94a3b8]">${Storage.escapeHtml(item.unit)}</span></p>
                <p class="text-[11px] text-[#475467] dark:text-[#94a3b8] mt-0.5 leading-snug">${Storage.escapeHtml(item.note)}</p>
            `;
            grid.appendChild(card);
        });

        const recList = document.getElementById("recommendations-list");
        recList.innerHTML = "";
        (data.recommendations || []).forEach(rec => {
            const li = document.createElement("li");
            li.className = "flex items-start gap-2.5";
            li.innerHTML = `<input type="checkbox" class="mt-1 rounded border-[#bfd5d8] accent-[#0e7c86] cursor-pointer"><span>${Storage.escapeHtml(rec)}</span>`;
            recList.appendChild(li);
        });

        Charts.renderFeatureImportance(data.feature_importances || []);
        const chatCtx = document.getElementById("chat-context-badge");
        if (chatCtx) chatCtx.textContent = `Linked: ${data.prediction_label} (${diabeticProb.toFixed(0)}%)`;
    }

    function loadEntryIntoResults(entry) {
        lastPatientData = entry.patient;
        lastPrediction = entry.prediction;
        if (entry.prediction.screening_mode !== "lifestyle_no_lab") {
            fillLabForm(entry.patient);
        }
        renderTestResults(entry.prediction);
        switchSection("results");
    }

    // =========================================================================
    // 5. MY REPORTS SECTION
    // =========================================================================
    function downloadTextReport(entry) {
        const prob = ((entry.prediction.confidence_scores?.Diabetic || 0) * 100).toFixed(1);
        const lines = [
            "SHARNA HEALTHCARE — DIABETES SCREENING REPORT",
            "================================================",
            `Date: ${entry.timestamp}`,
            `Screening Mode: ${entry.prediction.screening_mode === "lifestyle_no_lab" ? "Simple Lifestyle & Symptom Check" : "Clinical Lab Report (8 Metrics)"}`,
            `Result: ${entry.prediction.prediction_label}`,
            `Risk Tier: ${entry.prediction.risk_tier} (${prob}% estimated risk)`,
            "",
            "FACTOR BREAKDOWN:",
            ...(entry.prediction.feature_analysis || []).map(f => `- ${f.feature}: ${f.value} ${f.unit} [${f.status}] — ${f.note}`),
            "",
            "RECOMMENDED NEXT STEPS:",
            ...(entry.prediction.recommendations || []).map(r => `- ${r}`),
            "",
            "DISCLAIMER: Educational screening report only. Please consult a qualified doctor for medical diagnosis."
        ];
        const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `sharna-healthcare-report-${entry.id}.txt`;
        a.click();
        URL.revokeObjectURL(url);
        Storage.showToast("Downloaded report summary", "success");
    }

    function renderReportsSection() {
        const grid = document.getElementById("reports-list");
        const history = Storage.getHistory();
        if (!grid) return;

        if (!history.length) {
            grid.innerHTML = `<div class="col-span-full bg-white dark:bg-[#101b27] rounded-2xl border border-dashed border-[#bfd5d8] dark:border-[#284056] p-10 text-center text-sm text-[#475467] dark:text-[#94a3b8]">No reports available yet. Complete a screening in <strong>Take Test</strong> to generate a report.</div>`;
            return;
        }

        grid.innerHTML = "";
        history.forEach((entry, idx) => {
            const prob = ((entry.prediction.confidence_scores?.Diabetic || 0) * 100).toFixed(1);
            const isDiabetic = entry.prediction.prediction_label === "Diabetic";
            const card = document.createElement("div");
            card.className = "bg-white dark:bg-[#101b27] rounded-2xl border border-[#dce9eb] dark:border-[#1f3347] shadow-sm p-5 flex flex-col justify-between gap-4";
            card.innerHTML = `
                <div>
                    <div class="flex items-center justify-between gap-2 mb-2">
                        <span class="text-xs font-bold text-[#475467] dark:text-[#94a3b8]">Report #${history.length - idx}</span>
                        <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold ${isDiabetic ? "bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300" : "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300"}">
                            ${Storage.escapeHtml(entry.prediction.risk_tier)} (${prob}%)
                        </span>
                    </div>
                    <h4 class="text-base font-extrabold text-[#101828] dark:text-white">${entry.prediction.screening_mode === "lifestyle_no_lab" ? "Lifestyle & Symptom Report" : "Clinical Lab Report"}</h4>
                    <p class="text-xs text-[#475467] dark:text-[#94a3b8] mt-1">${Storage.escapeHtml(entry.timestamp)}</p>
                    <p class="text-xs text-[#475467] dark:text-[#b7c9d4] mt-3 line-clamp-2">
                        ${Storage.escapeHtml((entry.prediction.recommendations || [])[0] || "Review details inside report.")}
                    </p>
                </div>
                <div class="flex flex-wrap gap-2 pt-2 border-t border-[#edf5f6] dark:border-[#162434]">
                    <button class="view-rep-btn flex-1 px-3 py-2 rounded-xl text-xs font-semibold bg-[#1b2a4a] text-white hover:opacity-95 transition">View</button>
                    <button class="dl-rep-btn px-3 py-2 rounded-xl text-xs font-semibold bg-[#eef8f9] dark:bg-[#133238] text-[#0e7c86] dark:text-[#5eead4] hover:opacity-90 transition">Download</button>
                    <button class="print-rep-btn px-3 py-2 rounded-xl text-xs font-semibold bg-[#edf5f6] dark:bg-[#162434] text-[#101828] dark:text-slate-200 hover:opacity-90 transition">Print</button>
                </div>
            `;
            card.querySelector(".view-rep-btn").addEventListener("click", () => loadEntryIntoResults(entry));
            card.querySelector(".dl-rep-btn").addEventListener("click", () => downloadTextReport(entry));
            card.querySelector(".print-rep-btn").addEventListener("click", () => {
                loadEntryIntoResults(entry);
                setTimeout(() => window.print(), 250);
            });
            grid.appendChild(card);
        });
    }

    // =========================================================================
    // 6. HISTORY SECTION
    // =========================================================================
    function renderHistorySection() {
        const container = document.getElementById("history-list");
        const allHistory = Storage.getHistory();
        const filterVal = document.getElementById("history-filter-select")?.value || "all";

        const badge = document.getElementById("sidebar-history-badge");
        if (badge) badge.textContent = String(allHistory.length);

        const totalEl = document.getElementById("dash-total-count");
        const avgEl = document.getElementById("dash-avg-risk");
        const latestEl = document.getElementById("dash-latest-tier");
        const latestDateEl = document.getElementById("dash-latest-date");
        const highEl = document.getElementById("dash-high-count");

        if (totalEl) totalEl.textContent = String(allHistory.length);
        if (allHistory.length) {
            const probs = allHistory.map(e => (e.prediction.confidence_scores?.Diabetic || 0) * 100);
            const avg = probs.reduce((a, b) => a + b, 0) / probs.length;
            const highCount = allHistory.filter(e => ["High", "Very High"].includes(e.prediction.risk_tier)).length;
            if (avgEl) avgEl.textContent = `${avg.toFixed(1)}%`;
            if (latestEl) latestEl.textContent = allHistory[0].prediction.risk_tier || "—";
            if (latestDateEl) latestDateEl.textContent = allHistory[0].timestamp;
            if (highEl) highEl.textContent = String(highCount);
        } else {
            if (avgEl) avgEl.textContent = "—";
            if (latestEl) latestEl.textContent = "—";
            if (latestDateEl) latestDateEl.textContent = "No runs yet";
            if (highEl) highEl.textContent = "0";
        }

        Charts.renderHistoryTrend(allHistory, "history-trend-chart");

        const filtered = allHistory.filter(entry => {
            if (filterVal === "lifestyle_no_lab") return entry.prediction.screening_mode === "lifestyle_no_lab";
            if (filterVal === "clinical_lab") return entry.prediction.screening_mode !== "lifestyle_no_lab";
            if (filterVal === "elevated") return ["High", "Very High"].includes(entry.prediction.risk_tier);
            return true;
        });

        if (!container) return;
        if (!filtered.length) {
            container.innerHTML = `<p class="text-sm text-[#475467] dark:text-[#94a3b8] py-8 text-center">No matching assessments found.</p>`;
            return;
        }

        container.innerHTML = "";
        filtered.forEach(entry => {
            const prob = (entry.prediction.confidence_scores.Diabetic * 100).toFixed(1);
            const isDiabetic = entry.prediction.prediction_label === "Diabetic";
            const isLifestyle = entry.prediction.screening_mode === "lifestyle_no_lab";
            const row = document.createElement("div");
            row.className = "p-4 rounded-xl border border-[#dce9eb] dark:border-[#1f3347] flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#f5fafa] dark:hover:bg-[#162434]/50 transition";
            row.innerHTML = `
                <div>
                    <div class="flex flex-wrap items-center gap-2">
                        <span class="px-2.5 py-0.5 rounded-full text-xs font-bold ${isDiabetic ? "bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300" : "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300"}">
                            ${Storage.escapeHtml(entry.prediction.prediction_label)} (${prob}%)
                        </span>
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#eef8f9] dark:bg-[#133238] text-[#0e7c86] dark:text-[#5eead4]">
                            ${isLifestyle ? "No-Lab Lifestyle" : "Lab Report"}
                        </span>
                        <span class="text-xs text-slate-400">${Storage.escapeHtml(entry.timestamp)}</span>
                    </div>
                    <p class="text-xs text-[#475467] dark:text-[#94a3b8] mt-1.5 tabular-nums">
                        ${isLifestyle
                            ? `Age: <strong>${entry.patient.age}</strong> | BMI: <strong>${entry.patient.bmi}</strong> | Lifestyle Score: <strong>${entry.prediction.lifestyle_score ?? "—"}/${entry.prediction.max_lifestyle_score ?? 20}</strong>`
                            : `Glucose: <strong>${entry.patient.Glucose}</strong> | BMI: <strong>${entry.patient.BMI}</strong> | BP: <strong>${entry.patient.BloodPressure}</strong> | Age: <strong>${entry.patient.Age}</strong>`}
                    </p>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                    <button class="view-hist-btn px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#eef8f9] dark:bg-[#133238] text-[#0e7c86] dark:text-[#5eead4] hover:opacity-90 transition">
                        View Result
                    </button>
                    <button class="del-hist-btn px-2.5 py-1.5 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition" title="Delete">
                        Delete
                    </button>
                </div>
            `;
            row.querySelector(".view-hist-btn").addEventListener("click", () => loadEntryIntoResults(entry));
            row.querySelector(".del-hist-btn").addEventListener("click", () => {
                Storage.deleteHistoryEntry(entry.id);
                renderHistorySection();
                renderDashboard();
                Storage.showToast("Removed assessment", "info");
            });
            container.appendChild(row);
        });
    }

    function exportHistoryCsv() {
        const history = Storage.getHistory();
        if (!history.length) {
            Storage.showToast("No history records to export", "info");
            return;
        }
        const rows = [["Timestamp", "Mode", "Outcome", "Risk_Tier", "Risk_Percent"]];
        history.forEach(e => {
            const prob = ((e.prediction.confidence_scores?.Diabetic || 0) * 100).toFixed(1);
            rows.push([`"${e.timestamp}"`, e.prediction.screening_mode || "clinical_lab", e.prediction.prediction_label, e.prediction.risk_tier, prob]);
        });
        const blob = new Blob([rows.map(r => r.join(",")).join("\n")], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "sharna-healthcare-history.csv";
        a.click();
        URL.revokeObjectURL(url);
        Storage.showToast("Exported history CSV", "success");
    }

    // =========================================================================
    // 7. NEARBY HOSPITALS & CONTACT DOCTORS (LIVE GPS UP TO 100 KM)
    // =========================================================================
    function renderFacilityCards(list, gridEl, emptyMsg) {
        if (!gridEl) return;
        gridEl.innerHTML = "";
        if (!list.length) {
            gridEl.innerHTML = `<div class="col-span-full bg-white dark:bg-[#101b27] rounded-2xl border border-[#dce9eb] dark:border-[#1f3347] p-8 text-center text-sm text-[#475467] dark:text-[#b7c9d4]">${emptyMsg}</div>`;
            return;
        }

        list.forEach(h => {
            const card = document.createElement("div");
            card.className = "bg-white dark:bg-[#101b27] rounded-2xl border border-[#dce9eb] dark:border-[#1f3347] shadow-sm p-5 flex flex-col justify-between gap-4 animate-fade-up";
            card.innerHTML = `
                <div class="space-y-3">
                    <div class="flex items-start justify-between gap-2">
                        <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#eef8f9] dark:bg-[#133238] text-[#0e7c86] dark:text-[#5eead4] border border-[#cde6e9] dark:border-[#1e4d55]">
                            ${Storage.escapeHtml(h.type)}
                        </span>
                        <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#edf5f6] dark:bg-[#162434] text-[#1b2a4a] dark:text-slate-200 tabular-nums">
                            ${Storage.escapeHtml(String(h.distance_km))} km away
                        </span>
                    </div>
                    <h4 class="text-base font-extrabold text-[#101828] dark:text-white leading-snug">${Storage.escapeHtml(h.name)}</h4>
                    <div class="space-y-2 text-xs text-[#475467] dark:text-[#b7c9d4]">
                        <div class="flex items-start gap-2">
                            <i data-lucide="map-pin" class="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#0e7c86]"></i>
                            <span>${Storage.escapeHtml(h.address)}</span>
                        </div>
                        <div class="flex items-start gap-2">
                            <i data-lucide="clock" class="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#0e7c86]"></i>
                            <span><strong>Timings:</strong> ${Storage.escapeHtml(h.timings)}</span>
                        </div>
                        <div class="flex items-start gap-2">
                            <i data-lucide="user-round" class="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#0e7c86]"></i>
                            <span><strong>Doctors / Dept:</strong> ${Storage.escapeHtml(h.doctor_info)} (${Storage.escapeHtml(h.speciality)})</span>
                        </div>
                        ${h.phone && h.phone !== "Not listed" ? `
                        <div class="flex items-start gap-2">
                            <i data-lucide="phone" class="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#0e7c86]"></i>
                            <a href="tel:${Storage.escapeHtml(h.phone)}" class="font-semibold text-[#0e7c86] dark:text-[#5eead4] hover:underline">${Storage.escapeHtml(h.phone)}</a>
                        </div>` : ""}
                    </div>
                </div>
                <a href="${Storage.escapeHtml(h.maps_url)}" target="_blank" rel="noopener noreferrer"
                    class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1b2a4a] hover:opacity-95 text-white text-xs font-semibold transition">
                    <i data-lucide="navigation" class="w-3.5 h-3.5"></i>
                    <span>Open Directions in Maps</span>
                </a>
            `;
            gridEl.appendChild(card);
        });
        if (window.lucide) lucide.createIcons();
    }

    async function fetchHospitalsForSection(lat, lon, label, mode = "hospitals") {
        const radiusId = mode === "hospitals" ? "hosp-radius-select" : "doc-radius-select";
        const errId = mode === "hospitals" ? "hosp-error-banner" : "doc-error-banner";
        const statusId = mode === "hospitals" ? "hosp-status-bar" : "doc-status-bar";
        const statusTextId = mode === "hospitals" ? "hosp-status-text" : "doc-status-text";
        const countId = mode === "hospitals" ? "hosp-count-pill" : "doc-count-pill";
        const emptyId = mode === "hospitals" ? "hosp-empty-state" : "doc-empty-state";
        const gridId = mode === "hospitals" ? "hosp-results-grid" : "doc-results-grid";
        const mapId = mode === "hospitals" ? "hosp-map" : "doc-map";

        const errEl = document.getElementById(errId);
        errEl?.classList.add("hidden");
        const radiusKm = parseFloat(document.getElementById(radiusId)?.value) || 25;

        document.getElementById(emptyId)?.classList.add("hidden");
        document.getElementById(statusId)?.classList.remove("hidden");
        document.getElementById(statusTextId).textContent = `Searching within ${radiusKm} km of ${label}...`;
        document.getElementById(countId).textContent = "Loading...";

        if (mode === "hospitals") currentHospitalCoords = { lat, lon, label };
        else currentDoctorCoords = { lat, lon, label };

        const slowNotice = setTimeout(() => {
            const st = document.getElementById(statusTextId);
            if (st && document.getElementById(countId).textContent === "Loading...") {
                st.textContent = `Waking server & searching within ${radiusKm} km of ${label}...`;
            }
        }, 4000);

        try {
            const data = await Api.postJson("/nearby-hospitals", { lat, lon, radius_km: radiusKm }, 55000);
            const items = data.hospitals || [];
            if (mode === "hospitals") {
                cachedHospitals = items;
                applyHospitalFilter();
                LocationSvc?.renderMap(mapId, { lat, lon, label }, items);
            } else {
                cachedDoctors = items;
                applyDoctorFilter();
                LocationSvc?.renderMap(mapId, { lat, lon, label }, items);
            }
            document.getElementById(statusTextId).textContent = `Showing facilities within ${radiusKm} km of ${label}`;
        } catch (err) {
            errEl.textContent = err.message || "Could not load nearby facilities. Please try again.";
            errEl.classList.remove("hidden");
            document.getElementById(countId).textContent = "0 found";
            document.getElementById(gridId).innerHTML = "";
        } finally {
            clearTimeout(slowNotice);
        }
    }

    function applyHospitalFilter() {
        const filter = document.getElementById("hosp-type-filter")?.value || "all";
        const filtered = cachedHospitals.filter(h => {
            if (filter === "hospital") return h.type.toLowerCase().includes("hospital");
            if (filter === "clinic") return h.type.toLowerCase().includes("clinic") || h.type.toLowerCase().includes("doctor");
            if (filter === "emergency") return h.emergency || (h.timings || "").includes("24/7");
            return true;
        });
        document.getElementById("hosp-count-pill").textContent = `${filtered.length} found`;
        renderFacilityCards(filtered, document.getElementById("hosp-results-grid"), "No facilities matched this filter. Try expanding the radius up to 100 km.");
    }

    function applyDoctorFilter() {
        const filter = document.getElementById("doc-type-filter")?.value || "all";
        const filtered = cachedDoctors.filter(h => {
            if (filter === "doctors") return h.type.toLowerCase().includes("clinic") || h.type.toLowerCase().includes("doctor");
            if (filter === "phone") return h.phone && h.phone !== "Not listed";
            return true;
        });
        document.getElementById("doc-count-pill").textContent = `${filtered.length} found`;
        renderFacilityCards(filtered, document.getElementById("doc-results-grid"), "No clinics or doctors matched this filter. Try expanding the radius up to 100 km.");
    }

    async function locateUserAndSearch(mode) {
        const btnId = mode === "hospitals" ? "hosp-gps-btn" : "doc-gps-btn";
        const errId = mode === "hospitals" ? "hosp-error-banner" : "doc-error-banner";
        const btn = document.getElementById(btnId);
        const errEl = document.getElementById(errId);
        errEl?.classList.add("hidden");

        const originalHtml = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = `<span>Detecting Location...</span>`;

        try {
            const loc = await LocationSvc.detectLocation();
            if (loc.method === "ip") {
                Storage.showToast(
                    loc.reason === "denied"
                        ? "GPS blocked in browser — using approximate IP city. Allow location in address bar for exact GPS."
                        : "GPS unavailable — using approximate IP city location",
                    "info"
                );
            } else {
                // Non-blocking reverse geocode to replace raw coords with readable city/area
                LocationSvc.resolvePlaceName(loc.lat, loc.lon).then(place => {
                    if (!place) return;
                    const nice = `${place} (Live GPS)`;
                    const stId = mode === "hospitals" ? "hosp-status-text" : "doc-status-text";
                    const rId = mode === "hospitals" ? "hosp-radius-select" : "doc-radius-select";
                    const rk = document.getElementById(rId)?.value || 25;
                    const el = document.getElementById(stId);
                    if (el && el.textContent.includes(String(loc.lat))) {
                        el.textContent = `Showing facilities within ${rk} km of ${nice}`;
                    }
                });
            }
            await fetchHospitalsForSection(loc.lat, loc.lon, loc.label, mode);
        } catch (err) {
            errEl.textContent = err.message || "Could not detect location. Please type your city or pincode manually.";
            errEl.classList.remove("hidden");
        } finally {
            btn.disabled = false;
            btn.innerHTML = originalHtml;
            refreshIcons();
        }
    }

    function renderDoctorVisitPrep() {
        const box = document.getElementById("doc-visit-summary");
        if (!box) return;
        const latest = Storage.getHistory()[0];
        if (!latest) {
            box.textContent = "No screening completed yet. Take a quick test first so we can prepare a clean summary note for your doctor.";
            return;
        }
        const prob = ((latest.prediction.confidence_scores?.Diabetic || 0) * 100).toFixed(1);
        const flagged = (latest.prediction.feature_analysis || [])
            .filter(f => f.status !== "Normal")
            .map(f => `${f.feature}: ${f.value} ${f.unit} (${f.status})`)
            .join("; ");
        box.textContent = `Date: ${latest.timestamp} | Risk Level: ${latest.prediction.risk_tier} (${prob}%) | Key Flagged Factors: ${flagged || "None flagged"} | Requested Screening: HbA1c & Fasting Plasma Glucose.`;
    }

    // =========================================================================
    // 8. HEALTH GUIDE & DATASET STATS
    // =========================================================================
    async function loadDatasetStats() {
        try {
            const data = await Api.getJson("/dataset-stats");
            cachedDatasetStats = data.stats || {};
            document.getElementById("stat-total-records").textContent = cachedDatasetStats.total_records ?? "—";
            document.getElementById("stat-diabetic-rate").textContent = cachedDatasetStats.diabetic_rate_pct != null ? `${cachedDatasetStats.diabetic_rate_pct}%` : "—";
            document.getElementById("stat-counts-sub").textContent = `${cachedDatasetStats.diabetic_count ?? 0} Diabetic / ${cachedDatasetStats.non_diabetic_count ?? 0} Non-Diabetic`;
            Charts.renderDatasetStats(cachedDatasetStats);
            datasetStatsLoaded = true;
        } catch (err) {
            console.error("Dataset stats error:", err);
        }
    }

    function refreshVisibleChartsForTheme() {
        try {
            const isVisible = id => {
                const el = document.getElementById(id);
                return el && !el.classList.contains("hidden");
            };
            if (isVisible("section-results") && lastPrediction?.feature_importances) {
                Charts.renderFeatureImportance(lastPrediction.feature_importances);
            }
            if (isVisible("section-guide") && datasetStatsLoaded && cachedDatasetStats) {
                Charts.renderDatasetStats(cachedDatasetStats);
            }
            if (isVisible("section-dashboard")) {
                Charts.renderHistoryTrend(Storage.getHistory(), "dashboard-mini-trend");
            }
            if (isVisible("section-history")) {
                Charts.renderHistoryTrend(Storage.getHistory(), "history-trend-chart");
            }
        } catch (err) {
            console.error("Chart theme update error:", err);
        }
    }

    // =========================================================================
    // 9. INITIALIZATION & EVENT BINDINGS
    // =========================================================================
    document.addEventListener("DOMContentLoaded", () => {
        Storage.initTheme(refreshVisibleChartsForTheme);

        refreshIcons();
        Api.checkHealth();
        Api.initSettingsModal();
        Chatbot.init(() => ({ patientData: lastPatientData, lastPrediction }));
        computeLifestyleBmi();
        renderDashboard();

        // Sidebar navigation & mobile toggle
        document.querySelectorAll(".sidebar-nav-btn, [data-goto]").forEach(btn => {
            btn.addEventListener("click", () => {
                const target = btn.dataset.section || btn.dataset.goto;
                if (target) switchSection(target);
            });
        });
        document.getElementById("mobile-menu-btn")?.addEventListener("click", () => toggleMobileSidebar(true));
        document.getElementById("sidebar-close-btn")?.addEventListener("click", () => toggleMobileSidebar(false));
        document.getElementById("sidebar-backdrop")?.addEventListener("click", () => toggleMobileSidebar(false));

        // Theme toggle
        document.getElementById("theme-toggle-btn")?.addEventListener("click", () => {
            const isDark = document.documentElement.classList.contains("dark");
            Storage.applyTheme(isDark ? "light" : "dark", refreshVisibleChartsForTheme);
        });

        // Mode switcher (Take Test)
        document.getElementById("mode-btn-lifestyle")?.addEventListener("click", () => switchScreeningMode("lifestyle"));
        document.getElementById("mode-btn-lab")?.addEventListener("click", () => switchScreeningMode("lab"));

        // Lifestyle inputs & submission
        document.getElementById("ls-height")?.addEventListener("input", computeLifestyleBmi);
        document.getElementById("ls-weight")?.addEventListener("input", computeLifestyleBmi);
        document.getElementById("ls-sex")?.addEventListener("change", (e) => {
            document.getElementById("ls-gestational-row")?.classList.toggle("hidden", e.target.value !== "female");
        });
        document.querySelectorAll(".ls-sample-btn").forEach(btn => {
            btn.addEventListener("click", () => {
                applyLifestyleSample(btn.dataset.lsProfile);
                Storage.showToast(`Loaded ${btn.textContent.trim()} example`, "info");
            });
        });

        document.getElementById("lifestyle-form")?.addEventListener("submit", async (e) => {
            e.preventDefault();
            const errBanner = document.getElementById("ls-error-banner");
            const btn = document.getElementById("ls-submit-btn");
            errBanner.classList.add("hidden");

            const bmi = computeLifestyleBmi();
            const symptoms = Array.from(document.querySelectorAll(".ls-symptom:checked")).map(cb => cb.value);
            const payload = {
                age: parseFloat(document.getElementById("ls-age").value),
                sex: document.getElementById("ls-sex").value,
                bmi,
                waist_risk: document.getElementById("ls-waist").value,
                family_history: document.getElementById("ls-family").value,
                sugary_drinks: document.getElementById("ls-sugary").value,
                physically_active: document.getElementById("ls-active").checked,
                daily_produce: document.getElementById("ls-produce").checked,
                high_blood_pressure: document.getElementById("ls-bp").checked,
                gestational_diabetes: document.getElementById("ls-gestational").checked,
                symptoms
            };

            btn.disabled = true;
            btn.innerHTML = `<span>Analyzing Your Answers...</span>`;
            const slowTimer = setTimeout(() => { btn.innerHTML = `<span>Connecting to Server...</span>`; }, 3000);

            try {
                const data = await Api.postJson("/predict-lifestyle", payload);
                lastPatientData = payload;
                lastPrediction = data;
                Storage.saveHistoryEntry(payload, data);
                renderTestResults(data);
                renderDashboard();
                switchSection("results");
                Storage.showToast("Test complete — showing your results", "success");
            } catch (err) {
                errBanner.textContent = err.message || "Could not reach the server. Please try again.";
                errBanner.classList.remove("hidden");
                Storage.showToast("Test failed", "error");
            } finally {
                clearTimeout(slowTimer);
                btn.disabled = false;
                btn.innerHTML = `<i data-lucide="stethoscope" class="w-4 h-4"></i><span>Check My Diabetes Risk</span>`;
                if (window.lucide) lucide.createIcons();
            }
        });

        // Lab inputs & submission
        bindSliderAndInput("glucose", "glucose-slider", "Glucose");
        bindSliderAndInput("bmi", "bmi-slider", "BMI");
        bindSliderAndInput("blood-pressure", "bp-slider", "BloodPressure");

        document.querySelectorAll(".sample-profile-btn").forEach(btn => {
            btn.addEventListener("click", () => {
                const p = SAMPLE_LAB_PROFILES[btn.dataset.profile];
                if (p) {
                    fillLabForm(p);
                    Storage.showToast(`Loaded ${btn.textContent.trim()} example`, "info");
                }
            });
        });

        const bmiBox = document.getElementById("bmi-calculator-box");
        document.getElementById("bmi-helper-toggle")?.addEventListener("click", () => bmiBox.classList.toggle("hidden"));
        document.getElementById("bmi-calc-close")?.addEventListener("click", () => bmiBox.classList.add("hidden"));
        document.getElementById("bmi-apply-btn")?.addEventListener("click", () => {
            const h = parseFloat(document.getElementById("bmi-height").value);
            const w = parseFloat(document.getElementById("bmi-weight").value);
            if (h > 0 && w > 0) {
                const bmi = Number((w / Math.pow(h / 100, 2)).toFixed(1));
                document.getElementById("bmi").value = bmi;
                document.getElementById("bmi-slider").value = bmi;
                updateLiveBadge("BMI", bmi);
                bmiBox.classList.add("hidden");
                Storage.showToast(`Applied BMI: ${bmi}`, "success");
            }
        });

        document.getElementById("reset-form-btn")?.addEventListener("click", () => {
            document.getElementById("prediction-form").reset();
            document.getElementById("form-error-banner").classList.add("hidden");
            ["Glucose", "BMI", "BloodPressure"].forEach(m => updateLiveBadge(m, NaN));
        });

        document.getElementById("prediction-form")?.addEventListener("submit", async (e) => {
            e.preventDefault();
            const errBanner = document.getElementById("form-error-banner");
            const btn = document.getElementById("predict-submit-btn");
            errBanner.classList.add("hidden");

            const formData = new FormData(e.target);
            const payload = {};
            for (const [k, v] of formData.entries()) payload[k] = parseFloat(v);

            btn.disabled = true;
            btn.innerHTML = `<span>Analyzing Lab Values...</span>`;
            const slowTimer = setTimeout(() => { btn.innerHTML = `<span>Connecting to Server...</span>`; }, 3000);

            try {
                const data = await Api.postJson("/predict", payload);
                lastPatientData = payload;
                lastPrediction = data;
                Storage.saveHistoryEntry(payload, data);
                renderTestResults(data);
                renderDashboard();
                switchSection("results");
                Storage.showToast("Lab analysis complete", "success");
            } catch (err) {
                errBanner.textContent = err.message || "Could not connect to the prediction server.";
                errBanner.classList.remove("hidden");
                Storage.showToast("Lab analysis failed", "error");
            } finally {
                clearTimeout(slowTimer);
                btn.disabled = false;
                btn.innerHTML = `<i data-lucide="sparkles" class="w-4 h-4"></i><span>Analyze Lab Report</span>`;
                if (window.lucide) lucide.createIcons();
            }
        });

        // Results actions
        document.getElementById("print-report-btn")?.addEventListener("click", () => window.print());
        document.getElementById("copy-report-btn")?.addEventListener("click", async () => {
            if (!lastPrediction) return;
            const prob = (lastPrediction.confidence_scores.Diabetic * 100).toFixed(1);
            const summary = `Sharna Healthcare Screening Summary\nOutcome: ${lastPrediction.prediction_label} (${prob}% Risk, ${lastPrediction.risk_tier} Tier)\nNext Steps: ${(lastPrediction.recommendations || []).join(" | ")}`;
            try {
                await navigator.clipboard.writeText(summary);
                Storage.showToast("Summary copied to clipboard", "success");
            } catch {
                Storage.showToast("Clipboard permission denied", "error");
            }
        });
        document.getElementById("ask-ai-result-btn")?.addEventListener("click", () => {
            Chatbot.openWindow();
            Chatbot.sendMessage("Explain my latest result in simple terms and what I should do next.");
        });

        // History controls
        document.getElementById("history-filter-select")?.addEventListener("change", renderHistorySection);
        document.getElementById("export-history-csv-btn")?.addEventListener("click", exportHistoryCsv);
        document.getElementById("clear-history-btn")?.addEventListener("click", () => {
            Storage.clearHistory();
            renderHistorySection();
            renderDashboard();
            Storage.showToast("History cleared", "info");
        });

        // Nearby Hospitals controls
        document.getElementById("hosp-gps-btn")?.addEventListener("click", () => locateUserAndSearch("hospitals"));
        document.getElementById("hosp-manual-form")?.addEventListener("submit", async (e) => {
            e.preventDefault();
            const q = document.getElementById("hosp-manual-input").value.trim();
            const errEl = document.getElementById("hosp-error-banner");
            errEl?.classList.add("hidden");
            if (!q) return;
            try {
                const geo = await Api.postJson("/geocode", { query: q });
                fetchHospitalsForSection(geo.lat, geo.lon, geo.display_name.split(",")[0], "hospitals");
            } catch (err) {
                errEl.textContent = err.message || "Location not found.";
                errEl.classList.remove("hidden");
            }
        });
        document.getElementById("hosp-radius-select")?.addEventListener("change", () => {
            if (currentHospitalCoords) fetchHospitalsForSection(currentHospitalCoords.lat, currentHospitalCoords.lon, currentHospitalCoords.label, "hospitals");
        });
        document.getElementById("hosp-type-filter")?.addEventListener("change", applyHospitalFilter);

        // Contact Doctors controls
        document.getElementById("doc-gps-btn")?.addEventListener("click", () => locateUserAndSearch("doctors"));
        document.getElementById("doc-manual-form")?.addEventListener("submit", async (e) => {
            e.preventDefault();
            const q = document.getElementById("doc-manual-input").value.trim();
            const errEl = document.getElementById("doc-error-banner");
            errEl?.classList.add("hidden");
            if (!q) return;
            try {
                const geo = await Api.postJson("/geocode", { query: q });
                fetchHospitalsForSection(geo.lat, geo.lon, geo.display_name.split(",")[0], "doctors");
            } catch (err) {
                errEl.textContent = err.message || "Location not found.";
                errEl.classList.remove("hidden");
            }
        });
        document.getElementById("doc-radius-select")?.addEventListener("change", () => {
            if (currentDoctorCoords) fetchHospitalsForSection(currentDoctorCoords.lat, currentDoctorCoords.lon, currentDoctorCoords.label, "doctors");
        });
        document.getElementById("doc-type-filter")?.addEventListener("change", applyDoctorFilter);
        document.getElementById("copy-doc-prep-btn")?.addEventListener("click", async () => {
            const text = document.getElementById("doc-visit-summary")?.textContent || "";
            try {
                await navigator.clipboard.writeText(text);
                Storage.showToast("Doctor visit note copied", "success");
            } catch {
                Storage.showToast("Clipboard permission denied", "error");
            }
        });

        // Support direct hash links like #hospitals or #take-test
        const hash = window.location.hash.replace("#", "");
        if (hash && SECTION_TITLES[hash]) switchSection(hash);
    });
})();

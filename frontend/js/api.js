// Sharna Healthcare — Backend API Client & Cold-Start-Aware Health Check

window.SharnaApi = (function () {
    let keepAliveStarted = false;

    function getDefaultApiUrl() {
        const cfg = window.SHARNA_CONFIG || {};
        const host = window.location.hostname;
        const isLocal = host === "localhost" || host === "127.0.0.1" || window.location.protocol === "file:";
        return isLocal
            ? (cfg.LOCAL_API_URL || "http://127.0.0.1:5000")
            : (cfg.PRODUCTION_API_URL || "https://diabetes-prediction-ml-o4zt.onrender.com");
    }

    function getBaseUrl() {
        const saved = localStorage.getItem(window.SharnaStorage.KEYS.API_URL);
        return (saved || getDefaultApiUrl()).replace(/\/+$/, "");
    }

    async function postJson(path, body, timeoutMs = 55000) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const res = await fetch(`${getBaseUrl()}${path}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body),
                signal: controller.signal
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || `Server error (${res.status})`);
            return data;
        } finally {
            clearTimeout(timer);
        }
    }

    async function getJson(path, timeoutMs = 55000) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const res = await fetch(`${getBaseUrl()}${path}`, { signal: controller.signal });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || `Server error (${res.status})`);
            return data;
        } finally {
            clearTimeout(timer);
        }
    }

    function setPillState(state, label) {
        const dot = document.getElementById("api-status-dot");
        const text = document.getElementById("api-status-text");
        const pill = document.getElementById("api-status-pill");
        if (!dot || !text || !pill) return;

        text.textContent = label;
        if (state === "online") {
            dot.className = "w-2 h-2 rounded-full bg-emerald-500";
            pill.className = "cursor-pointer flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800";
        } else if (state === "waking") {
            dot.className = "w-2 h-2 rounded-full bg-amber-400 animate-pulse";
            pill.className = "cursor-pointer flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800";
        } else {
            dot.className = "w-2 h-2 rounded-full bg-rose-500";
            pill.className = "cursor-pointer flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800";
        }
    }

    async function checkHealth(retryOnce = true) {
        setPillState("waking", "Connecting...");

        const wakeNotice = setTimeout(() => {
            const text = document.getElementById("api-status-text");
            if (text && text.textContent === "Connecting...") {
                setPillState("waking", "Waking Server...");
            }
        }, 3500);

        try {
            const data = await getJson("/health", 55000);
            clearTimeout(wakeNotice);
            if (data.status === "healthy") {
                setPillState("online", "System Online");
                if (!keepAliveStarted) {
                    keepAliveStarted = true;
                    setInterval(() => { getJson("/health", 30000).catch(() => {}); }, 600000);
                }
                return true;
            }
            throw new Error("Unhealthy");
        } catch {
            clearTimeout(wakeNotice);
            if (retryOnce) {
                setPillState("waking", "Retrying Server...");
                await new Promise(r => setTimeout(r, 3500));
                return checkHealth(false);
            }
            setPillState("offline", "Server Offline (Click to Retry)");
            return false;
        }
    }

    function initSettingsModal() {
        const pill = document.getElementById("api-status-pill");
        if (pill) {
            pill.title = "Click to check or wake server";
            pill.addEventListener("click", () => checkHealth(true));
        }

        const modal = document.getElementById("api-modal");
        const openBtn = document.getElementById("open-api-modal-btn");
        const closeBtn = document.getElementById("close-api-modal-btn");
        const resetBtn = document.getElementById("reset-api-url-btn");
        const saveBtn = document.getElementById("save-api-url-btn");
        const input = document.getElementById("api-url-input");
        if (!modal || !openBtn) return;

        openBtn.addEventListener("click", () => {
            input.value = getBaseUrl();
            modal.classList.remove("hidden");
        });
        closeBtn?.addEventListener("click", () => modal.classList.add("hidden"));
        resetBtn?.addEventListener("click", () => {
            localStorage.removeItem(window.SharnaStorage.KEYS.API_URL);
            input.value = getDefaultApiUrl();
            modal.classList.add("hidden");
            checkHealth(true);
            window.SharnaStorage.showToast("Reset to default server URL", "info");
        });
        saveBtn?.addEventListener("click", async () => {
            const url = input.value.trim();
            if (!url) return;
            localStorage.setItem(window.SharnaStorage.KEYS.API_URL, url.replace(/\/+$/, ""));
            modal.classList.add("hidden");
            const ok = await checkHealth(true);
            window.SharnaStorage.showToast(
                ok ? "Connected to Sharna Healthcare API" : "Saved URL, server did not respond yet",
                ok ? "success" : "error"
            );
        });
    }

    return {
        getDefaultApiUrl,
        getBaseUrl,
        postJson,
        getJson,
        checkHealth,
        initSettingsModal
    };
})();

// Sharna Healthcare — Storage, Theme, Formatting & Toast Helpers

window.SharnaStorage = (function () {
    const KEYS = {
        API_URL: "sharna_api_url",
        HISTORY: "sharna_prediction_history",
        THEME: "sharna_theme"
    };

    // Migrate any legacy keys seamlessly so user history is preserved
    function migrateLegacyKeys() {
        const legacyMap = [
            ["diacare_api_url", KEYS.API_URL],
            ["diacare_prediction_history", KEYS.HISTORY],
            ["diacare_theme", KEYS.THEME]
        ];
        legacyMap.forEach(([oldKey, newKey]) => {
            const oldVal = localStorage.getItem(oldKey);
            if (oldVal !== null && localStorage.getItem(newKey) === null) {
                localStorage.setItem(newKey, oldVal);
            }
            if (oldVal !== null) localStorage.removeItem(oldKey);
        });
    }

    function escapeHtml(str) {
        return String(str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    function showToast(message, type = "info") {
        const container = document.getElementById("toast-container");
        if (!container) return;
        const toast = document.createElement("div");
        const colors = {
            success: "bg-emerald-700 text-white",
            error: "bg-rose-700 text-white",
            info: "bg-[#1b2a4a] text-white border border-[#2d4473]"
        };
        toast.className = `pointer-events-auto px-4 py-2.5 rounded-xl text-xs font-semibold shadow-lg animate-fade-up ${colors[type] || colors.info}`;
        toast.textContent = message;
        container.appendChild(toast);
        setTimeout(() => {
            toast.style.opacity = "0";
            toast.style.transition = "opacity 0.25s ease";
            setTimeout(() => toast.remove(), 250);
        }, 2800);
    }

    function getHistory() {
        try {
            return JSON.parse(localStorage.getItem(KEYS.HISTORY) || "[]");
        } catch {
            return [];
        }
    }

    function saveHistoryEntry(patientData, predictionData) {
        const history = getHistory();
        history.unshift({
            id: Date.now(),
            timestamp: new Date().toLocaleString(),
            patient: patientData,
            prediction: predictionData
        });
        localStorage.setItem(KEYS.HISTORY, JSON.stringify(history.slice(0, 30)));
        return history;
    }

    function deleteHistoryEntry(id) {
        const updated = getHistory().filter(item => item.id !== id);
        localStorage.setItem(KEYS.HISTORY, JSON.stringify(updated));
        return updated;
    }

    function clearHistory() {
        localStorage.removeItem(KEYS.HISTORY);
    }

    function applyTheme(theme, onThemeChange) {
        const html = document.documentElement;
        const moon = document.getElementById("theme-icon-moon");
        const sun = document.getElementById("theme-icon-sun");
        if (theme === "dark") {
            html.classList.add("dark");
            moon?.classList.add("hidden");
            sun?.classList.remove("hidden");
        } else {
            html.classList.remove("dark");
            moon?.classList.remove("hidden");
            sun?.classList.add("hidden");
        }
        localStorage.setItem(KEYS.THEME, theme);
        if (typeof onThemeChange === "function") onThemeChange(theme);
    }

    function initTheme(onThemeChange) {
        const saved = localStorage.getItem(KEYS.THEME);
        const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
        applyTheme(saved || (prefersDark ? "dark" : "light"), onThemeChange);
    }

    migrateLegacyKeys();

    return {
        KEYS,
        escapeHtml,
        showToast,
        getHistory,
        saveHistoryEntry,
        deleteHistoryEntry,
        clearHistory,
        applyTheme,
        initTheme
    };
})();

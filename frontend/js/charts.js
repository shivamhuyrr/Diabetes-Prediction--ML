// Sharna Healthcare — Chart.js Renderers (Safe Instance Cleanup)

window.SharnaCharts = (function () {
    function destroyExisting(ctx) {
        if (typeof Chart === "undefined" || !ctx) return;
        const existing = Chart.getChart(ctx);
        if (existing) existing.destroy();
    }

    function getColors() {
        const isDark = document.documentElement.classList.contains("dark");
        return {
            text: isDark ? "#cbd5e1" : "#475569",
            grid: isDark ? "#1e293b" : "#f1f5f9"
        };
    }

    function renderFeatureImportance(importances) {
        if (typeof Chart === "undefined") return;
        const ctx = document.getElementById("feature-importance-chart");
        if (!ctx || !importances || !importances.length) return;
        const c = getColors();
        destroyExisting(ctx);

        new Chart(ctx, {
            type: "bar",
            data: {
                labels: importances.map(i => i.feature),
                datasets: [{
                    label: "Weight (%)",
                    data: importances.map(i => Number((i.importance * 100).toFixed(1))),
                    backgroundColor: "#0d9488",
                    borderRadius: 6
                }]
            },
            options: {
                indexAxis: "y",
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: {
                    x: { beginAtZero: true, grid: { color: c.grid }, ticks: { color: c.text } },
                    y: { grid: { display: false }, ticks: { color: c.text, font: { size: 11 } } }
                }
            }
        });
    }

    function renderHistoryTrend(allHistory, canvasId = "history-trend-chart") {
        if (typeof Chart === "undefined") return null;
        const ctx = document.getElementById(canvasId);
        if (!ctx) return null;
        const c = getColors();
        const chronological = [...allHistory].reverse();
        destroyExisting(ctx);

        return new Chart(ctx, {
            type: "line",
            data: {
                labels: chronological.length
                    ? chronological.map((e, idx) => `#${idx + 1} (${e.timestamp.split(",")[0]})`)
                    : ["Start"],
                datasets: [{
                    label: "Estimated Risk (%)",
                    data: chronological.length
                        ? chronological.map(e => Number(((e.prediction.confidence_scores?.Diabetic || 0) * 100).toFixed(1)))
                        : [0],
                    borderColor: "#0d9488",
                    backgroundColor: "rgba(13, 148, 136, 0.14)",
                    fill: true,
                    tension: 0.35,
                    pointRadius: chronological.length ? 4 : 0,
                    pointBackgroundColor: "#0f172a"
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { labels: { color: c.text } } },
                scales: {
                    x: { grid: { display: false }, ticks: { color: c.text, font: { size: 11 } } },
                    y: { beginAtZero: true, max: 100, grid: { color: c.grid }, ticks: { color: c.text } }
                }
            }
        });
    }

    function renderDatasetStats(stats) {
        if (typeof Chart === "undefined") return;
        const c = getColors();

        const distCtx = document.getElementById("outcome-dist-chart");
        if (distCtx) {
            destroyExisting(distCtx);
            new Chart(distCtx, {
                type: "doughnut",
                data: {
                    labels: ["Non-Diabetic", "Diabetic"],
                    datasets: [{
                        data: [stats.non_diabetic_count || 0, stats.diabetic_count || 0],
                        backgroundColor: ["#0d9488", "#e11d48"],
                        borderWidth: 0
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { labels: { color: c.text } } }
                }
            });
        }

        const barCtx = document.getElementById("averages-bar-chart");
        if (barCtx) {
            const avg = stats.averages_by_outcome || {};
            const metrics = ["Glucose", "BMI", "BloodPressure", "Age", "Insulin"];
            destroyExisting(barCtx);
            new Chart(barCtx, {
                type: "bar",
                data: {
                    labels: metrics,
                    datasets: [
                        { label: "Non-Diabetic Avg", data: metrics.map(m => avg.non_diabetic?.[m] || 0), backgroundColor: "#0d9488", borderRadius: 6 },
                        { label: "Diabetic Avg", data: metrics.map(m => avg.diabetic?.[m] || 0), backgroundColor: "#e11d48", borderRadius: 6 }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { labels: { color: c.text } } },
                    scales: {
                        x: { grid: { display: false }, ticks: { color: c.text } },
                        y: { beginAtZero: true, grid: { color: c.grid }, ticks: { color: c.text } }
                    }
                }
            });
        }
    }

    return {
        renderFeatureImportance,
        renderHistoryTrend,
        renderDatasetStats
    };
})();

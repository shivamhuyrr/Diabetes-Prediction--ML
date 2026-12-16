// Sharna Healthcare — Chart.js Renderers

window.SharnaCharts = (function () {
    let featureImportanceChart = null;
    let outcomeDistChart = null;
    let averagesBarChart = null;
    let historyTrendChart = null;

    function getColors() {
        const isDark = document.documentElement.classList.contains("dark");
        return {
            text: isDark ? "#b7c9d4" : "#475467",
            grid: isDark ? "#1f3347" : "#edf5f6"
        };
    }

    function renderFeatureImportance(importances) {
        const ctx = document.getElementById("feature-importance-chart");
        if (!ctx || !importances || !importances.length) return;
        const c = getColors();

        if (featureImportanceChart) featureImportanceChart.destroy();
        featureImportanceChart = new Chart(ctx, {
            type: "bar",
            data: {
                labels: importances.map(i => i.feature),
                datasets: [{
                    label: "Factor Weight (%)",
                    data: importances.map(i => Number((i.importance * 100).toFixed(1))),
                    backgroundColor: "#0e7c86",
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
        const ctx = document.getElementById(canvasId);
        if (!ctx) return;
        const c = getColors();
        const chronological = [...allHistory].reverse();

        if (historyTrendChart && canvasId === "history-trend-chart") {
            historyTrendChart.destroy();
        }
        const chart = new Chart(ctx, {
            type: "line",
            data: {
                labels: chronological.length
                    ? chronological.map((e, idx) => `#${idx + 1} (${e.timestamp.split(",")[0]})`)
                    : ["No Data"],
                datasets: [{
                    label: "Estimated Risk (%)",
                    data: chronological.length
                        ? chronological.map(e => Number(((e.prediction.confidence_scores?.Diabetic || 0) * 100).toFixed(1)))
                        : [0],
                    borderColor: "#0e7c86",
                    backgroundColor: "rgba(14, 124, 134, 0.14)",
                    fill: true,
                    tension: 0.35,
                    pointRadius: chronological.length ? 4 : 0,
                    pointBackgroundColor: "#1b2a4a"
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

        if (canvasId === "history-trend-chart") historyTrendChart = chart;
        return chart;
    }

    function renderDatasetStats(stats) {
        const c = getColors();
        const distCtx = document.getElementById("outcome-dist-chart");
        if (distCtx) {
            if (outcomeDistChart) outcomeDistChart.destroy();
            outcomeDistChart = new Chart(distCtx, {
                type: "doughnut",
                data: {
                    labels: ["Non-Diabetic", "Diabetic"],
                    datasets: [{
                        data: [stats.non_diabetic_count || 0, stats.diabetic_count || 0],
                        backgroundColor: ["#0e7c86", "#e11d48"],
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
            if (averagesBarChart) averagesBarChart.destroy();
            averagesBarChart = new Chart(barCtx, {
                type: "bar",
                data: {
                    labels: metrics,
                    datasets: [
                        { label: "Non-Diabetic Avg", data: metrics.map(m => avg.non_diabetic?.[m] || 0), backgroundColor: "#0e7c86", borderRadius: 6 },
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

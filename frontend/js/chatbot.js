// Sharna Healthcare AI — Assistant Drawer

window.SharnaChatbot = (function () {
    let chatHistory = [];
    let contextProvider = () => ({ patientData: null, lastPrediction: null });

    function formatMarkdown(text) {
        let safe = window.SharnaStorage.escapeHtml(text);
        safe = safe.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
        safe = safe.replace(/`([^`]+)`/g, '<code class="bg-[#edf5f6] dark:bg-[#162434] px-1 py-0.5 rounded text-[11px]">$1</code>');
        safe = safe.replace(/^### (.+)$/gm, '<div class="font-bold text-[#101828] dark:text-white mt-1 mb-1">$1</div>');
        safe = safe.replace(/^- (.+)$/gm, '<div class="flex gap-1.5 ml-1"><span>•</span><span>$1</span></div>');
        safe = safe.replace(/\n/g, "<br>");
        return safe;
    }

    function resetWelcome() {
        chatHistory = [];
        const container = document.getElementById("chat-messages");
        if (!container) return;
        container.innerHTML = `
            <div class="flex items-start gap-2.5">
                <div class="w-7 h-7 rounded-full bg-[#eef8f9] dark:bg-[#133238] text-[#0e7c86] dark:text-[#5eead4] flex items-center justify-center shrink-0 mt-0.5">
                    <i data-lucide="bot" class="w-3.5 h-3.5"></i>
                </div>
                <div class="bg-white dark:bg-[#101b27] border border-[#dce9eb] dark:border-[#1f3347] rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-xs sm:text-sm text-[#101828] dark:text-slate-200 shadow-sm">
                    Hello! I'm <strong>Sharna Healthcare AI</strong>. Ask me in simple words about your test result, symptoms, healthy food habits, or what medical tests to ask a doctor for.
                </div>
            </div>
        `;
        if (window.lucide) lucide.createIcons();
    }

    function appendMessage(role, text) {
        const container = document.getElementById("chat-messages");
        if (!container) return;
        const wrapper = document.createElement("div");

        if (role === "user") {
            wrapper.className = "flex justify-end";
            wrapper.innerHTML = `<div class="max-w-[82%] bg-[#1b2a4a] text-white rounded-2xl rounded-tr-sm px-3.5 py-2 text-xs sm:text-sm shadow-sm">${window.SharnaStorage.escapeHtml(text)}</div>`;
        } else {
            wrapper.className = "flex items-start gap-2.5";
            wrapper.innerHTML = `
                <div class="w-7 h-7 rounded-full bg-[#eef8f9] dark:bg-[#133238] text-[#0e7c86] dark:text-[#5eead4] flex items-center justify-center shrink-0 mt-0.5">
                    <i data-lucide="bot" class="w-3.5 h-3.5"></i>
                </div>
                <div class="max-w-[85%] bg-white dark:bg-[#101b27] border border-[#dce9eb] dark:border-[#1f3347] rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-xs sm:text-sm text-[#101828] dark:text-slate-200 shadow-sm leading-relaxed">${formatMarkdown(text)}</div>
            `;
        }

        container.appendChild(wrapper);
        container.scrollTop = container.scrollHeight;
        if (window.lucide) lucide.createIcons();
    }

    function showTyping() {
        const container = document.getElementById("chat-messages");
        if (!container) return;
        const el = document.createElement("div");
        el.id = "chat-typing-indicator";
        el.className = "flex items-center gap-2.5";
        el.innerHTML = `
            <div class="w-7 h-7 rounded-full bg-[#eef8f9] dark:bg-[#133238] text-[#0e7c86] flex items-center justify-center shrink-0">
                <i data-lucide="bot" class="w-3.5 h-3.5"></i>
            </div>
            <div class="bg-white dark:bg-[#101b27] border border-[#dce9eb] dark:border-[#1f3347] rounded-2xl px-3.5 py-2.5 flex gap-1">
                <span class="w-1.5 h-1.5 rounded-full bg-slate-400 typing-dot"></span>
                <span class="w-1.5 h-1.5 rounded-full bg-slate-400 typing-dot"></span>
                <span class="w-1.5 h-1.5 rounded-full bg-slate-400 typing-dot"></span>
            </div>
        `;
        container.appendChild(el);
        container.scrollTop = container.scrollHeight;
        if (window.lucide) lucide.createIcons();
    }

    function renderSuggestions(suggestions) {
        const bar = document.getElementById("chat-suggestions");
        if (!bar || !suggestions || !suggestions.length) return;
        bar.innerHTML = "";
        suggestions.forEach(q => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "chat-chip shrink-0 px-2.5 py-1 rounded-full bg-[#edf5f6] dark:bg-[#162434] hover:bg-[#eef8f9] text-[11px] font-medium text-[#101828] dark:text-slate-300 transition";
            btn.textContent = q;
            btn.addEventListener("click", () => sendMessage(q));
            bar.appendChild(btn);
        });
    }

    async function sendMessage(message) {
        const trimmed = message.trim();
        if (!trimmed) return;

        appendMessage("user", trimmed);
        chatHistory.push({ role: "user", content: trimmed });
        showTyping();

        const ctx = contextProvider();
        try {
            const data = await window.SharnaApi.postJson("/chat", {
                message: trimmed,
                history: chatHistory.slice(-8),
                patient_data: ctx.patientData,
                last_prediction: ctx.lastPrediction
            });
            document.getElementById("chat-typing-indicator")?.remove();
            const reply = data.reply || "I could not generate a response.";
            appendMessage("assistant", reply);
            chatHistory.push({ role: "assistant", content: reply });
            if (data.suggestions) renderSuggestions(data.suggestions);
        } catch {
            document.getElementById("chat-typing-indicator")?.remove();
            appendMessage("assistant", "I couldn't connect to the server right now. Please check that the API is online.");
        }
    }

    function openWindow() {
        document.getElementById("chat-window")?.classList.remove("hidden");
        document.getElementById("chat-input")?.focus();
    }

    function init(getContextFn) {
        if (typeof getContextFn === "function") contextProvider = getContextFn;
        resetWelcome();

        document.getElementById("toggle-chat-btn")?.addEventListener("click", () => {
            const win = document.getElementById("chat-window");
            win.classList.toggle("hidden");
            if (!win.classList.contains("hidden")) document.getElementById("chat-input")?.focus();
        });
        document.getElementById("close-chat-btn")?.addEventListener("click", () => {
            document.getElementById("chat-window")?.classList.add("hidden");
        });
        document.getElementById("clear-chat-btn")?.addEventListener("click", () => {
            resetWelcome();
            window.SharnaStorage.showToast("Chat cleared", "info");
        });
        document.querySelectorAll(".chat-chip").forEach(chip => {
            chip.addEventListener("click", () => sendMessage(chip.textContent));
        });
        document.getElementById("chat-form")?.addEventListener("submit", (e) => {
            e.preventDefault();
            const input = document.getElementById("chat-input");
            const msg = input.value;
            input.value = "";
            sendMessage(msg);
        });
    }

    return { init, openWindow, sendMessage };
})();

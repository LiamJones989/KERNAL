
/* =====================================================
   K.E.R.N.E.L. AI - COMMAND CENTER
   Version 1.0.0

   Server monitoring and dashboard controller
===================================================== */


/* ================= CONFIGURATION ================= */

// Leave empty if the dashboard is hosted on your home
// server. Otherwise, enter its full address.
//
// Example: "http://192.168.1.100:3000"

const SERVER_BASE_URL = "";

const CONFIG = {
    healthEndpoint: "/health",
    statusEndpoint: "/api/status",

    refreshInterval: 10000,
    requestTimeout: 5000,

    maxActivityEntries: 15
};


/* ================= HELPERS ================= */

const $ = (id) => document.getElementById(id);

function setText(id, value) {
    const element = $(id);
    if (element) element.textContent = value;
}

function setProgress(id, value) {
    const element = $(id);

    if (!element) return;

    const number = Number(value);

    if (!Number.isFinite(number)) {
        element.style.width = "0%";
        return;
    }

    element.style.width = `${Math.max(0, Math.min(100, number))}%`;
}

function serverURL(endpoint) {
    return `${SERVER_BASE_URL.replace(/\/$/, "")}${endpoint}`;
}

function formatTime() {
    return new Date().toLocaleTimeString([], {
        hour12: false
    });
}

function formatUptime(seconds) {
    if (!Number.isFinite(Number(seconds))) {
        return String(seconds);
    }

    seconds = Math.max(0, Number(seconds));

    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);

    if (days > 0) {
        return `${days}d ${hours}h`;
    }

    return `${hours}h ${minutes}m`;
}


/* ================= ACTIVITY LOG ================= */

function addActivity(title, description, type = "normal") {
    const container = $("activityList");

    if (!container) return;

    const item = document.createElement("div");
    item.className = "activity-item";

    const dot = document.createElement("span");
    dot.className = "activity-dot";

    if (type === "error") {
        dot.style.background = "var(--red)";
    } else if (type === "warning") {
        dot.style.background = "var(--yellow)";
    }

    const content = document.createElement("div");

    const heading = document.createElement("strong");
    heading.textContent = title;

    const descriptionElement = document.createElement("p");
    descriptionElement.textContent = description;

    content.append(heading, descriptionElement);

    const time = document.createElement("time");
    time.textContent = formatTime();

    item.append(dot, content, time);

    container.prepend(item);

    while (container.children.length > CONFIG.maxActivityEntries) {
        container.lastElementChild.remove();
    }
}


/* ================= CLOCK ================= */

function updateClock() {
    const now = new Date();

    setText("clock", now.toLocaleTimeString([], {
        hour12: false
    }));

    setText("date", now.toLocaleDateString([], {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric"
    }));
}

updateClock();
setInterval(updateClock, 1000);


/* ================= SERVER STATUS ================= */

let previousServerStatus = null;
let lastResponseTime = null;
let isChecking = false;

async function request(url) {
    const controller = new AbortController();

    const timeout = setTimeout(() => {
        controller.abort();
    }, CONFIG.requestTimeout);

    try {
        return await fetch(url, {
            method: "GET",
            cache: "no-store",
            signal: controller.signal,
            headers: {
                "Accept": "application/json"
            }
        });
    } finally {
        clearTimeout(timeout);
    }
}


function updateServerDisplay(status, message) {
    const statusElement = $("serverStatus");
    const indicator = $("serverIndicator");
    const dot = $("sidebarDot");

    if (!statusElement || !indicator) return;

    statusElement.className = `server-status ${status}`;
    indicator.className = `server-indicator ${status}`;

    if (dot) {
        dot.className = `status-dot ${
            status === "checking" ? "" : status
        }`;
    }

    setText("serverStatus", status.toUpperCase());
    setText("serverDescription", message);

    setText(
        "sidebarStatus",
        status === "online"
            ? "Home server operational"
            : status === "offline"
                ? "Server unavailable"
                : "Checking server..."
    );
}


async function checkServer() {
    if (isChecking) return;

    isChecking = true;

    updateServerDisplay("checking", "Checking home server...");

    const start = performance.now();

    try {
        const response = await request(
            serverURL(CONFIG.healthEndpoint)
        );

        const elapsed = Math.round(performance.now() - start);

        lastResponseTime = elapsed;

        // Receiving an HTTP response means the server
        // is reachable, even if it returns an error code.

        const isHealthy = response.ok;

        updateServerDisplay(
            isHealthy ? "online" : "offline",
            isHealthy
                ? "Server responding normally"
                : `Health check returned HTTP ${response.status}`
        );

        setText("responseTime", `${elapsed} ms`);
        setText("lastCheck", formatTime());
        setText("networkResponse", `${elapsed} ms`);

        if (previousServerStatus !== isHealthy) {
            addActivity(
                isHealthy
                    ? "Home server connected"
                    : "Server health check failed",
                isHealthy
                    ? `Server responded in ${elapsed} ms.`
                    : `Health endpoint returned HTTP ${response.status}.`,
                isHealthy ? "normal" : "error"
            );
        }

        previousServerStatus = isHealthy;

        // Retrieve additional system metrics.

        if (isHealthy) {
            await loadSystemStatus();
        }

    } catch (error) {
        const message = error.name === "AbortError"
            ? "Connection timed out"
            : "Unable to reach the home server";

        updateServerDisplay("offline", message);

        setText("responseTime", "-- ms");
        setText("lastCheck", formatTime());
        setText("networkResponse", "Unavailable");

        if (previousServerStatus !== false) {
            addActivity(
                "Home server disconnected",
                message,
                "error"
            );
        }

        previousServerStatus = false;

    } finally {
        isChecking = false;
    }
}


/* ================= SYSTEM METRICS ================= */

async function loadSystemStatus() {
    try {
        const response = await request(
            serverURL(CONFIG.statusEndpoint)
        );

        if (!response.ok) {
            throw new Error("System metrics unavailable");
        }

        const data = await response.json();

        updateMetrics(data);

    } catch (error) {
        // The health monitor can still work without
        // a system metrics endpoint.

        setText("cpuDescription", "Metrics API unavailable");
        setText("ramDescription", "Metrics API unavailable");
    }
}


function updateMetrics(data) {
    // CPU

    const cpu = data.cpu?.usage ?? data.cpu;

    if (cpu !== undefined && Number.isFinite(Number(cpu))) {
        const value = Number(cpu);

        setText("cpuUsage", value);
        setProgress("cpuBar", value);

        setText(
            "cpuDescription",
            value > 80 ? "High CPU utilization" : "CPU operating normally"
        );
    }

    // MEMORY

    const ram = data.ram?.usage ?? data.ram?.percent ??
        data.memory?.percent ?? data.ram;

    if (ram !== undefined && Number.isFinite(Number(ram))) {
        const value = Number(ram);

        setText("ramUsage", value);
        setProgress("ramBar", value);

        setText(
            "ramDescription",
            value > 85 ? "Memory usage is high" : "Memory operating normally"
        );
    }

    // UPTIME

    const uptime = data.uptime;

    if (uptime !== undefined) {
        setText(
            "uptime",
            typeof uptime === "number"
                ? formatUptime(uptime)
                : uptime
        );
    }

    // SERVER INFORMATION

    if (data.hostname) {
        setText("hostname", data.hostname);
    }

    if (data.ip || data.ipAddress) {
        setText("ipAddress", data.ip || data.ipAddress);
    }

    if (data.os || data.operatingSystem) {
        setText(
            "operatingSystem",
            data.os || data.operatingSystem
        );
    }

    if (data.port) {
        setText("serverPort", data.port);
    }

    if (data.connection) {
        setText("connectionType", data.connection);
    }
}


/* ================= NETWORK STATUS ================= */

function updateNetwork() {
    const connected = navigator.onLine;

    setText(
        "networkStatus",
        connected ? "Network available" : "Network disconnected"
    );

    setText(
        "networkDescription",
        connected
            ? "Browser reports an active network connection"
            : "Browser reports no network connection"
    );

    setText(
        "internetStatus",
        connected ? "Network available" : "Offline"
    );

    setText(
        "dashboardStatus",
        "Active"
    );
}

window.addEventListener("online", () => {
    updateNetwork();

    addActivity(
        "Network connection restored",
        "Browser reports network connectivity."
    );

    checkServer();
});

window.addEventListener("offline", () => {
    updateNetwork();

    addActivity(
        "Network connection lost",
        "Browser reports no network connection.",
        "error"
    );
});


/* ================= REFRESH CONTROLS ================= */

const refreshButton = $("refreshButton");

if (refreshButton) {
    refreshButton.addEventListener("click", async () => {
        refreshButton.disabled = true;

        const label = refreshButton.querySelector("span");

        if (label) label.textContent = "Checking...";

        await checkServer();

        refreshButton.disabled = false;

        if (label) label.textContent = "Refresh";
    });
}


/* ================= INITIALIZATION ================= */

function initializeDashboard() {
    updateNetwork();

    setText("hostname", "Waiting for server...");
    setText("cpuDescription", "Waiting for system data");
    setText("ramDescription", "Waiting for system data");

    addActivity(
        "K.E.R.N.E.L. initialized",
        "Command Center v1.0 started."
    );

    checkServer();

    // Automatic server monitoring.

    setInterval(checkServer, CONFIG.refreshInterval);

    console.log(
        "%c K.E.R.N.E.L. COMMAND CENTER ",
        "background:#102d25;color:#39dc91;font-weight:bold;padding:8px;"
    );

    console.log("Dashboard initialized.");
}

initializeDashboard();

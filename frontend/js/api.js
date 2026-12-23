// Shared Frontend API & Auth Helper (auto-detects localhost vs Vercel production)
const API_BASE =
    window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
        ? "http://localhost:3000/api"
        : "/api";

function getToken() {
    return localStorage.getItem("quiz_token");
}

function getUser() {
    const raw = localStorage.getItem("quiz_user");
    return raw ? JSON.parse(raw) : null;
}

function saveAuth(token, user) {
    localStorage.setItem("quiz_token", token);
    localStorage.setItem("quiz_user", JSON.stringify(user));
}

function logout() {
    localStorage.removeItem("quiz_token");
    localStorage.removeItem("quiz_user");
    window.location.href = "./index.html";
}

// Redirect to login page if user is not logged in with the expected role (or Student missing Student ID)
function requireRole(expectedRole) {
    const token = getToken();
    const user = getUser();
    if (!token || !user || user.role !== expectedRole) {
        window.location.href = `./login-form.html?role=${expectedRole}`;
        return null;
    }
    if (expectedRole === "student" && !user.student_id) {
        window.location.href = "./login-form.html?role=student&needId=1";
        return null;
    }
    return user;
}

// Common fetch wrapper: sends JSON, attaches JWT Bearer token, throws clear errors
async function apiFetch(path, options = {}) {
    const token = getToken();
    const headers = {
        "Content-Type": "application/json",
        ...(options.headers || {}),
    };

    if (token) {
        headers["Authorization"] = `Bearer ${token}`;
    }

    const response = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers,
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        const message = data?.error?.message || `Request failed (${response.status})`;
        throw new Error(message);
    }

    return data;
}

// Upload a question image/diagram file (PNG, JPG, WEBP, GIF) and return its public URL
async function apiUploadImage(file) {
    const token = getToken();
    const formData = new FormData();
    formData.append("image", file);

    const headers = {};
    if (token) {
        headers["Authorization"] = `Bearer ${token}`;
    }

    const response = await fetch(`${API_BASE}/faculty/upload-image`, {
        method: "POST",
        headers,
        body: formData,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        const message = data?.error?.message || `Image upload failed (${response.status})`;
        throw new Error(message);
    }

    return data.image_url;
}

// Safely escape text before putting it inside innerHTML
function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text == null ? "" : String(text);
    return div.innerHTML;
}

// Auto-initialize Mobile Top Navbar & Slide-Out Sidebar Drawer on all portal pages
(function initMobileDrawer() {
    const setup = () => {
        const shell = document.querySelector(".app-shell");
        const sidebar = shell?.querySelector(".sidebar");
        if (!shell || !sidebar || document.querySelector(".mobile-topbar")) return;

        const roleBadge = sidebar.querySelector(".badge")?.textContent?.trim() || "";

        const topbar = document.createElement("header");
        topbar.className = "mobile-topbar no-print";
        topbar.innerHTML = `
            <div class="mobile-topbar-left">
                <button type="button" class="mobile-menu-btn" aria-label="Open navigation menu" aria-expanded="false">
                    <svg class="ico" viewBox="0 0 24 24"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
                </button>
                <span class="mobile-brand-title">CUB<span>/</span>Exam Portal</span>
            </div>
            ${roleBadge ? `<span class="badge">${escapeHtml(roleBadge)}</span>` : ""}
        `;

        const backdrop = document.createElement("div");
        backdrop.className = "sidebar-backdrop no-print";

        shell.insertBefore(topbar, shell.firstChild);
        document.body.appendChild(backdrop);

        const menuBtn = topbar.querySelector(".mobile-menu-btn");

        function setOpen(open) {
            sidebar.classList.toggle("drawer-open", open);
            backdrop.classList.toggle("visible", open);
            document.body.classList.toggle("no-scroll", open);
            menuBtn.setAttribute("aria-expanded", String(open));
        }

        menuBtn.addEventListener("click", () => {
            setOpen(!sidebar.classList.contains("drawer-open"));
        });
        backdrop.addEventListener("click", () => setOpen(false));
        sidebar.querySelectorAll("a, button").forEach((el) => {
            el.addEventListener("click", () => {
                if (window.innerWidth <= 860) setOpen(false);
            });
        });
        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape") setOpen(false);
        });
    };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", setup);
    } else {
        setup();
    }
})();

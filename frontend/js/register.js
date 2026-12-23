// 1. Read optional "?role=faculty" or "?role=student" from URL
const params = new URLSearchParams(window.location.search);
let role = params.get("role") === "faculty" ? "faculty" : "student";

// 2. Grab DOM Elements
const form = document.querySelector("#register-form");
const tabStudent = document.querySelector("#tab-student");
const tabFaculty = document.querySelector("#tab-faculty");
const formTitle = document.querySelector("#form-title");
const formSubtitle = document.querySelector("#form-subtitle");
const studentIdWrap = document.querySelector("#student-id-wrap");
const fullNameInput = document.querySelector("#full-name");
const studentIdInput = document.querySelector("#student-id");
const emailInput = document.querySelector("#email");
const passwordInput = document.querySelector("#password");
const confirmInput = document.querySelector("#confirm-password");
const togglePassBtn = document.querySelector("#toggle-pass");
const errorMsg = document.querySelector("#error-msg");
const submitBtn = document.querySelector("#submit-btn");
const loginLink = document.querySelector("#login-link");

function showError(msg) {
    errorMsg.textContent = msg;
    errorMsg.classList.remove("hidden");
}

function clearError() {
    errorMsg.textContent = "";
    errorMsg.classList.add("hidden");
}

// 3. Update Role Tab UI
function updateRoleUI() {
    clearError();
    const isFaculty = role === "faculty";

    tabStudent.classList.toggle("active", !isFaculty);
    tabFaculty.classList.toggle("active", isFaculty);
    tabFaculty.classList.toggle("faculty", isFaculty);
    submitBtn.classList.toggle("faculty", isFaculty);

    if (isFaculty) {
        formTitle.textContent = "Faculty Registration";
        formSubtitle.textContent = "Create a faculty account to create quizzes and start exams.";
        studentIdWrap.classList.add("hidden");
        studentIdInput.required = false;
        loginLink.href = "./login-form.html?role=faculty";
    } else {
        formTitle.textContent = "Student Registration";
        formSubtitle.textContent = "Create your student account to join live exams.";
        studentIdWrap.classList.remove("hidden");
        studentIdInput.required = true;
        loginLink.href = "./login-form.html?role=student";
    }
}

tabStudent.addEventListener("click", () => {
    role = "student";
    updateRoleUI();
});

tabFaculty.addEventListener("click", () => {
    role = "faculty";
    updateRoleUI();
});

// 4. Password Show/Hide Toggle
togglePassBtn.addEventListener("click", () => {
    const isHidden = passwordInput.type === "password";
    passwordInput.type = isHidden ? "text" : "password";
    confirmInput.type = isHidden ? "text" : "password";
    togglePassBtn.textContent = isHidden ? "Hide" : "Show";
});

// 5. Submit Registration to Hono Backend
form.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearError();

    if (role === "student" && !studentIdInput.value.trim()) {
        showError("Please enter your Student ID.");
        studentIdInput.focus();
        return;
    }

    if (passwordInput.value !== confirmInput.value) {
        showError("Passwords do not match.");
        return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = "Creating account...";

    try {
        const endpoint =
            role === "faculty" ? "/auth/faculty/register" : "/auth/student/register";

        const payload = {
            name: fullNameInput.value.trim(),
            email: emailInput.value.trim(),
            password: passwordInput.value,
        };
        if (role === "student") {
            payload.student_id = studentIdInput.value.trim();
        }

        const data = await apiFetch(endpoint, {
            method: "POST",
            body: JSON.stringify(payload),
        });

        saveAuth(data.token, data.user);

        if (data.user.role === "faculty") {
            window.location.href = "./faculty-dashboard.html";
        } else {
            window.location.href = "./student-dashboard.html";
        }
    } catch (err) {
        showError(err.message);
        submitBtn.disabled = false;
        submitBtn.textContent = "Create Account";
    }
});

updateRoleUI();

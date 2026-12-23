// 1. Read "?role=student" or "?role=faculty" from the URL
const params = new URLSearchParams(window.location.search);
const role = params.get("role") === "faculty" ? "faculty" : "student";

// 2. Main Login Elements
const form = document.querySelector("#login-form");
const roleBadge = document.querySelector("#role-badge");
const formTitle = document.querySelector("#form-title");
const formSubtitle = document.querySelector("#form-subtitle");
const studentIdWrap = document.querySelector("#student-id-wrap");
const studentIdInput = document.querySelector("#student-id");
const emailInput = document.querySelector("#email");
const passwordInput = document.querySelector("#password");
const togglePassBtn = document.querySelector("#toggle-pass");
const loginSuccess = document.querySelector("#login-success");
const errorMsg = document.querySelector("#error-msg");
const submitBtn = document.querySelector("#submit-btn");
const registerLink = document.querySelector("#register-link");

// Recovery Forms
const forgotPassForm = document.querySelector("#forgot-pass-form");
const recoverIdForm = document.querySelector("#recover-id-form");
const openForgotPassBtn = document.querySelector("#open-forgot-pass-btn");
const openRecoverIdBtn = document.querySelector("#open-recover-id-btn");

const fpEmail = document.querySelector("#fp-email");
const sendOtpBtn = document.querySelector("#send-otp-btn");
const fpOtpBanner = document.querySelector("#fp-otp-banner");
const fpResetFields = document.querySelector("#fp-reset-fields");
const fpCode = document.querySelector("#fp-code");
const fpNewPass = document.querySelector("#fp-new-pass");
const confirmResetBtn = document.querySelector("#confirm-reset-btn");
const fpError = document.querySelector("#fp-error");

const ridEmail = document.querySelector("#rid-email");
const ridPass = document.querySelector("#rid-pass");
const ridResult = document.querySelector("#rid-result");
const ridError = document.querySelector("#rid-error");
const ridSubmitBtn = document.querySelector("#rid-submit-btn");
const ridUseBtn = document.querySelector("#rid-use-btn");

let recoveredStudentId = "";

function showError(msg) {
    errorMsg.textContent = msg;
    errorMsg.classList.remove("hidden");
}

function clearError() {
    errorMsg.textContent = "";
    errorMsg.classList.add("hidden");
}

function showPanel(panel) {
    form.classList.toggle("hidden", panel !== "login");
    forgotPassForm.classList.toggle("hidden", panel !== "forgot");
    recoverIdForm.classList.toggle("hidden", panel !== "recoverId");
}

// 3. Update Form Labels & Styling based on Role
function updateUI() {
    clearError();

    if (role === "faculty") {
        roleBadge.textContent = "Faculty";
        roleBadge.classList.add("faculty");
        submitBtn.classList.add("faculty");
        formTitle.textContent = "Faculty Login";
        formSubtitle.textContent = "Sign in to manage CUB question papers and start live exams.";
        studentIdWrap.classList.add("hidden");
        studentIdInput.required = false;
        registerLink.href = "./register.html?role=faculty";
    } else {
        roleBadge.textContent = "Student";
        formTitle.textContent = "Student Login";
        formSubtitle.textContent = "Sign in with your Student ID to join exams and check results.";
        studentIdWrap.classList.remove("hidden");
        studentIdInput.required = true;
        registerLink.href = "./register.html?role=student";
    }
}

// 4. Password Show/Hide Toggle
togglePassBtn.addEventListener("click", () => {
    const isHidden = passwordInput.type === "password";
    passwordInput.type = isHidden ? "text" : "password";
    togglePassBtn.textContent = isHidden ? "Hide" : "Show";
});

// 5. Switch between Login, Forgot Password, and Recover Student ID panels
openForgotPassBtn.addEventListener("click", () => {
    fpEmail.value = emailInput.value.trim();
    fpError.classList.add("hidden");
    fpOtpBanner.classList.add("hidden");
    fpResetFields.classList.add("hidden");
    showPanel("forgot");
    fpEmail.focus();
});

openRecoverIdBtn.addEventListener("click", () => {
    ridEmail.value = emailInput.value.trim();
    ridError.classList.add("hidden");
    ridResult.classList.add("hidden");
    ridUseBtn.classList.add("hidden");
    showPanel("recoverId");
    ridEmail.focus();
});

document.querySelectorAll(".back-to-login-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
        showPanel("login");
    });
});

// 6. Step A of Forgot Password -> Request 6-digit Reset Code
sendOtpBtn.addEventListener("click", async () => {
    fpError.classList.add("hidden");
    fpOtpBanner.classList.add("hidden");
    const email = fpEmail.value.trim();
    if (!email) {
        fpError.textContent = "Please enter your registered email first.";
        fpError.classList.remove("hidden");
        return;
    }

    sendOtpBtn.disabled = true;
    sendOtpBtn.textContent = "Generating code...";
    try {
        const data = await apiFetch("/auth/forgot-password", {
            method: "POST",
            body: JSON.stringify({ email, role }),
        });

        fpOtpBanner.innerHTML = `Reset code generated (valid 10 min): <span class="otp-code-pill">${escapeHtml(
            data.demo_reset_code
        )}</span>`;
        fpOtpBanner.classList.remove("hidden");
        fpResetFields.classList.remove("hidden");
        fpCode.value = data.demo_reset_code;
        fpNewPass.focus();
    } catch (err) {
        fpError.textContent = err.message;
        fpError.classList.remove("hidden");
    } finally {
        sendOtpBtn.disabled = false;
        sendOtpBtn.textContent = "Resend 6-Digit Reset Code";
    }
});

// 7. Step B of Forgot Password -> Verify Code & Update Password
forgotPassForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    fpError.classList.add("hidden");

    const email = fpEmail.value.trim();
    const resetCode = fpCode.value.trim();
    const newPassword = fpNewPass.value;

    if (!resetCode || newPassword.length < 6) {
        fpError.textContent = "Enter the 6-digit code and a new password (min 6 characters).";
        fpError.classList.remove("hidden");
        return;
    }

    confirmResetBtn.disabled = true;
    confirmResetBtn.textContent = "Updating...";
    try {
        const data = await apiFetch("/auth/reset-password", {
            method: "POST",
            body: JSON.stringify({ email, reset_code: resetCode, new_password: newPassword }),
        });

        emailInput.value = email;
        passwordInput.value = "";
        loginSuccess.textContent = data.message;
        loginSuccess.classList.remove("hidden");
        showPanel("login");
        passwordInput.focus();
    } catch (err) {
        fpError.textContent = err.message;
        fpError.classList.remove("hidden");
    } finally {
        confirmResetBtn.disabled = false;
        confirmResetBtn.textContent = "Update Password";
    }
});

// 8. Recover Forgotten Student ID (Students Only)
recoverIdForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    ridError.classList.add("hidden");
    ridResult.classList.add("hidden");
    ridUseBtn.classList.add("hidden");

    ridSubmitBtn.disabled = true;
    ridSubmitBtn.textContent = "Checking...";
    try {
        const data = await apiFetch("/auth/student/recover-id", {
            method: "POST",
            body: JSON.stringify({
                email: ridEmail.value.trim(),
                password: ridPass.value,
            }),
        });

        recoveredStudentId = data.student_id;
        ridResult.innerHTML = `Found account for <strong>${escapeHtml(
            data.name
        )}</strong> — Your Student ID: <span class="otp-code-pill">${escapeHtml(data.student_id)}</span>`;
        ridResult.classList.remove("hidden");
        ridUseBtn.classList.remove("hidden");
    } catch (err) {
        ridError.textContent = err.message;
        ridError.classList.remove("hidden");
    } finally {
        ridSubmitBtn.disabled = false;
        ridSubmitBtn.textContent = "Recover Student ID";
    }
});

ridUseBtn.addEventListener("click", () => {
    studentIdInput.value = recoveredStudentId;
    emailInput.value = ridEmail.value.trim();
    passwordInput.value = ridPass.value;
    showPanel("login");
    submitBtn.focus();
});

// 9. Submit Login to Hono Backend (/api/auth/*)
form.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearError();
    loginSuccess.classList.add("hidden");

    if (role === "student" && !studentIdInput.value.trim()) {
        showError("Please enter your Student ID.");
        studentIdInput.focus();
        return;
    }

    submitBtn.disabled = true;

    try {
        const endpoint = role === "faculty" ? "/auth/faculty/login" : "/auth/student/login";
        const payload = {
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
    } finally {
        submitBtn.disabled = false;
    }
});

updateUI();

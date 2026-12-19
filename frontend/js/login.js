const email = document.querySelector("#email");
const password = document.querySelector("#password");
const togglePassBtn = document.querySelector("#toggle-pass");

const role = new URLSearchParams(window.location.search).get("role");

const badge = document.querySelector(".badge");

console.log(badge.textContent);

badge.textContent = role;
console.log(role);

email.addEventListener("input", (e) => {
    console.log(e.target.value);
});

password.addEventListener("input", (e) => {
    console.log(e.target.value);
});

togglePassBtn.addEventListener("click", (e) => {
    if (password.type === "password") {
        password.type = "text";
        togglePassBtn.textContent = "🫪";
    } else {
        password.type = "password";
        togglePassBtn.textContent = "🙄";
    }
});

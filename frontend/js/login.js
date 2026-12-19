const email = document.querySelector("#email");
const password = document.querySelector("#password");
const togglePassBtn = document.querySelector("#toggle-pass");

email.addEventListener("input", (e) => {
    console.log(e.target.value);
});

password.addEventListener("input", (e) => {
    console.log(e.target.value);
});

togglePassBtn.addEventListener("click", (e) => {});

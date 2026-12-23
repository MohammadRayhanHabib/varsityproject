const user = requireRole("student");
const rawExam = sessionStorage.getItem("active_exam");

if (user && !rawExam) {
    window.location.href = "./student-dashboard.html";
} else if (user && rawExam) {
    const exam = JSON.parse(rawExam);
    const draftKey = `exam_draft_${exam.attempt_id}`;

    // Load refresh-safe draft answers (supports both MCQ letters & Written text)
    const answers = JSON.parse(localStorage.getItem(draftKey) || "{}");
    let isSubmitting = false;
    let timerId = null;

    const titleEl = document.querySelector("#exam-title");
    const metaEl = document.querySelector("#exam-meta");
    const timerBox = document.querySelector("#timer-box");
    const printBtn = document.querySelector("#print-paper-btn");
    const cubHeaderEl = document.querySelector("#cub-paper-header");
    const questionsContainer = document.querySelector("#questions-container");
    const answeredCountEl = document.querySelector("#answered-count");
    const answeredCountTopEl = document.querySelector("#answered-count-top");
    const examForm = document.querySelector("#exam-form");
    const submitBtn = document.querySelector("#submit-exam-btn");
    const errorBox = document.querySelector("#exam-error");

    const fullCourseLabel = exam.course_code ? `${exam.course_code}: ${exam.session_title}` : exam.session_title;
    const setMetaTag = exam.total_sets > 1 && exam.assigned_set ? ` • Set ${exam.assigned_set}` : "";
    titleEl.textContent = fullCourseLabel;
    metaEl.textContent = `Exam Code: ${exam.exam_code}${setMetaTag} • ${exam.questions.length} Questions • Full Marks: ${exam.total_marks}`;

    // Render Official CUB Paper Header & Logged-in Student Info Strip
    cubHeaderEl.innerHTML = buildCubHeaderHtml(exam);
    const studentStripEl = document.querySelector("#student-info-strip");
    if (studentStripEl) {
        studentStripEl.innerHTML = `
            <span><strong>Student Name:</strong> ${escapeHtml(user.name)}</span>
            <span><strong>Student ID:</strong> ${escapeHtml(user.student_id || "N/A")}</span>
            ${exam.total_sets > 1 && exam.assigned_set ? `<span><strong>Assigned Set:</strong> Set ${escapeHtml(exam.assigned_set)}</span>` : ""}
        `;
    }

    printBtn.addEventListener("click", () => {
        window.print();
    });

    function updateAnsweredCount() {
        let count = 0;
        for (const q of exam.questions) {
            const val = answers[q.id];
            if (typeof val === "string" && val.trim().length > 0) {
                count += 1;
            }
        }
        const label = `${count} / ${exam.questions.length} answered`;
        answeredCountEl.textContent = label;
        answeredCountTopEl.textContent = label;
    }

    // 1. Render CUB Paper Questions (supports both Written & MCQ)
    function renderQuestions() {
        questionsContainer.innerHTML = exam.questions
            .map((q, index) => {
                let answerHtml = "";

                const isImagePaper = q.question_type === "written" && Boolean(q.image_url);
                if (q.question_type === "written") {
                    const savedText = answers[q.id] || "";
                    answerHtml = `
                        <div class="written-answer-wrap">
                            <label class="written-answer-label" for="ans_${q.id}">
                                ${
                                    isImagePaper
                                        ? "Optional Answer Notes (leave blank if writing on paper — just click Submit Exam below):"
                                        : `Answer Script (Question ${index + 1}) — show steps clearly:`
                                }
                            </label>
                            <textarea
                                id="ans_${q.id}"
                                class="written-answer-box"
                                data-qid="${q.id}"
                                placeholder="${
                                    isImagePaper
                                        ? "Optional: type your answer here, or leave empty if submitting offline paper..."
                                        : `Write your solution for Question ${index + 1} here...`
                                }"
                            >${escapeHtml(savedText)}</textarea>
                        </div>
                    `;
                } else {
                    const options = [
                        { key: "A", label: "(a)", text: q.option_a },
                        { key: "B", label: "(b)", text: q.option_b },
                        { key: "C", label: "(c)", text: q.option_c },
                        { key: "D", label: "(d)", text: q.option_d },
                    ];

                    const optionsHtml = options
                        .map((opt) => {
                            const checked = answers[q.id] === opt.key;
                            return `
                                <label class="paper-option ${checked ? "selected" : ""}">
                                    <input
                                        type="radio"
                                        name="q_${q.id}"
                                        value="${opt.key}"
                                        data-qid="${q.id}"
                                        ${checked ? "checked" : ""}
                                    />
                                    <span><strong>${opt.label}</strong> ${escapeHtml(opt.text)}</span>
                                </label>
                            `;
                        })
                        .join("");

                    answerHtml = `<div class="paper-options">${optionsHtml}</div>`;
                }

                const imageHtml = q.image_url
                    ? `<div class="paper-q-image-wrap">
                           <img src="${escapeHtml(q.image_url)}" alt="Question ${index + 1} figure" class="paper-q-image zoomable-q-img" title="Click to zoom full screen" />
                           <div class="img-zoom-hint no-print">Tap or click image to zoom full screen</div>
                       </div>`
                    : "";

                return `
                    <section class="paper-question">
                        <div class="paper-q-num">${index + 1}.</div>
                        <div class="paper-q-body">
                            <div class="paper-q-text">${escapeHtml(q.question_text)}</div>
                            ${imageHtml}
                            ${answerHtml}
                        </div>
                        <div class="paper-q-marks">(${q.marks})</div>
                    </section>
                `;
            })
            .join("");

        updateAnsweredCount();
    }

    // 2. Auto-Save MCQ Radio Selections & Click-to-Zoom Question Image Lightbox
    questionsContainer.addEventListener("click", (e) => {
        const img = e.target.closest(".zoomable-q-img");
        if (!img) return;
        const box = document.createElement("div");
        box.className = "img-lightbox no-print";
        box.innerHTML = `<img src="${img.src}" alt="Zoomed question paper" />`;
        box.addEventListener("click", () => box.remove());
        document.body.appendChild(box);
    });

    questionsContainer.addEventListener("change", (e) => {
        if (e.target.type !== "radio") return;
        const qid = e.target.dataset.qid;
        answers[qid] = e.target.value;
        localStorage.setItem(draftKey, JSON.stringify(answers));

        const qBlock = e.target.closest(".paper-question");
        qBlock.querySelectorAll(".paper-option").forEach((lbl) => lbl.classList.remove("selected"));
        e.target.closest(".paper-option").classList.add("selected");

        updateAnsweredCount();
    });

    // 3. Auto-Save Written Textarea Answers
    questionsContainer.addEventListener("input", (e) => {
        if (e.target.tagName !== "TEXTAREA") return;
        const qid = e.target.dataset.qid;
        answers[qid] = e.target.value;
        localStorage.setItem(draftKey, JSON.stringify(answers));
        updateAnsweredCount();
    });

    // 4. Submit Examination Script to Backend
    async function submitExam(auto = false) {
        if (isSubmitting) return;
        if (!auto && !confirm("Are you sure you want to submit your examination script?")) return;

        isSubmitting = true;
        clearInterval(timerId);
        submitBtn.disabled = true;
        submitBtn.textContent = "Submitting...";
        errorBox.classList.add("hidden");

        try {
            const result = await apiFetch(`/student/attempts/${exam.attempt_id}/submit`, {
                method: "POST",
                body: JSON.stringify({ answers }),
            });

            localStorage.removeItem(draftKey);
            sessionStorage.removeItem("active_exam");
            window.location.href = `./result.html?attemptId=${result.attempt_id}`;
        } catch (err) {
            isSubmitting = false;
            submitBtn.disabled = false;
            submitBtn.textContent = "Submit Examination Script";
            errorBox.textContent = err.message;
            errorBox.classList.remove("hidden");
        }
    }

    examForm.addEventListener("submit", (e) => {
        e.preventDefault();
        submitExam(false);
    });

    // 5. Countdown Timer Synced to Server expires_at (supports multi-hour CUB exams)
    const expiresMs = new Date(exam.expires_at).getTime();

    function tickTimer() {
        const remainingSec = Math.max(0, Math.floor((expiresMs - Date.now()) / 1000));
        const hrs = Math.floor(remainingSec / 3600);
        const mins = String(Math.floor((remainingSec % 3600) / 60)).padStart(2, "0");
        const secs = String(remainingSec % 60).padStart(2, "0");

        timerBox.textContent = hrs > 0 ? `${hrs}:${mins}:${secs}` : `${mins}:${secs}`;

        if (remainingSec <= 60) {
            timerBox.classList.add("warning");
        }

        if (remainingSec === 0) {
            submitExam(true);
        }
    }

    renderQuestions();
    tickTimer();
    timerId = setInterval(tickTimer, 1000);
}

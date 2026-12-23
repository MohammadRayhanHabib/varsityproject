const user = requireRole("faculty");

if (user) {
    const params = new URLSearchParams(window.location.search);
    let currentQuizId = Number(params.get("quizId")) || null;
    let showAnswerKey = true;

    // Studio Toolbar Elements
    const saveStatePill = document.querySelector("#save-state-pill");
    const toggleKeyBtn = document.querySelector("#toggle-key-btn");
    const printBtn = document.querySelector("#print-btn");
    const savePaperBtn = document.querySelector("#save-paper-btn");
    const launchQuizBtn = document.querySelector("#launch-quiz-btn");
    const studioStatus = document.querySelector("#studio-status");
    const liveBanner = document.querySelector("#studio-live-banner");
    const liveTitle = document.querySelector("#live-title");
    const liveCode = document.querySelector("#live-code");
    const copyLiveCodeBtn = document.querySelector("#copy-live-code-btn");

    // Inline Editable CUB Paper Elements
    const cubPaper = document.querySelector("#cub-paper");
    const tplSchool = document.querySelector("#tpl-school");
    const tplDept = document.querySelector("#tpl-dept");
    const tplTerm = document.querySelector("#tpl-term");
    const tplCourseCode = document.querySelector("#tpl-course-code");
    const tplTitle = document.querySelector("#tpl-title");
    const tplTeacher = document.querySelector("#tpl-teacher");
    const tplDate = document.querySelector("#tpl-date");
    const tplMinutes = document.querySelector("#tpl-minutes");
    const tplDurationLabel = document.querySelector("#tpl-duration-label");
    const tplTotalMarks = document.querySelector("#tpl-total-marks");
    const tplInstructions = document.querySelector("#tpl-instructions");
    const questionsEditor = document.querySelector("#paper-questions-editor");
    const addMcqBtn = document.querySelector("#add-mcq-btn");
    const setTabs = document.querySelector("#set-tabs");
    const setSplitHint = document.querySelector("#set-split-hint");

    // In-memory state of all questions on the Canva-style paper
    let questions = [];
    let activeSetFilter = "ALL";
    let customFullMarks = false;
    let customDurationText = false;
    let pendingImageIdx = null;

    function getActiveTargetSet() {
        return activeSetFilter === "ALL" ? "A" : activeSetFilter;
    }

    function updateSetBarUI() {
        if (!setTabs) return;
        const counts = { A: 0, B: 0, C: 0, D: 0 };
        questions.forEach((q) => {
            const s = (q.question_set || "A").toUpperCase();
            if (counts[s] !== undefined) counts[s] += 1;
        });
        setTabs.querySelectorAll(".set-tab").forEach((btn) => {
            const s = btn.dataset.set;
            btn.classList.toggle("active", s === activeSetFilter);
            if (s === "ALL") {
                btn.textContent = `All Sets (${questions.length})`;
            } else {
                btn.textContent = `Set ${s} (${counts[s]})`;
            }
        });

        const nonEmptySets = ["A", "B", "C", "D"].filter((s) => counts[s] > 0);
        if (setSplitHint) {
            if (nonEmptySets.length > 1) {
                setSplitHint.className = "set-split-hint active-split";
                setSplitHint.textContent = `Auto-Split Active (${nonEmptySets.map((s) => `Set ${s}`).join(", ")}) — students will be evenly divided across sets`;
            } else {
                setSplitHint.className = "set-split-hint";
                setSplitHint.textContent = "Single Set — switch to Set B/C/D and add questions to auto-split students";
            }
        }
        if (addMcqBtn) {
            addMcqBtn.textContent = `+ Add Quiz Question to Set ${getActiveTargetSet()}`;
        }
    }

    if (setTabs) {
        setTabs.addEventListener("click", (e) => {
            const btn = e.target.closest(".set-tab");
            if (!btn) return;
            activeSetFilter = btn.dataset.set || "ALL";
            renderQuestions();
        });
    }

    // Hidden file input reused for uploading an image to any question
    const imagePicker = document.createElement("input");
    imagePicker.type = "file";
    imagePicker.accept = "image/png,image/jpeg,image/webp,image/gif";
    imagePicker.className = "hidden no-print";
    document.body.appendChild(imagePicker);

    imagePicker.addEventListener("change", async () => {
        const file = imagePicker.files[0];
        imagePicker.value = "";
        if (!file || pendingImageIdx === null || !questions[pendingImageIdx]) return;

        const targetIdx = pendingImageIdx;
        showStatus("Uploading question image...");
        try {
            const url = await apiUploadImage(file);
            questions[targetIdx].image_url = url;
            renderQuestions();
            markDirty();
            showStatus(`Image attached to Question ${targetIdx + 1}! Click "Save Quiz" to keep changes.`);
        } catch (err) {
            showStatus(err.message, true);
        } finally {
            pendingImageIdx = null;
        }
    });

    // Common CUB Quiz Template (pre-loaded whenever creating a new quiz)
    function getCommonQuizTemplate() {
        return {
            school_name: "SCHOOL OF SCIENCE AND ENGINEERING",
            department_name: "Department of Computer Science and Engineering",
            exam_term: "Quiz 01, Fall 2026",
            course_code: "CSE-1303.1",
            title: "Data Structures & Algorithms",
            course_teacher: user.name,
            exam_date: getTodayFormatted(),
            default_time_sec: 900,
            instructions:
                "(Answer all questions. Figures in the right margin indicate full marks. Click/select the single best option for each question. Writing anything irrelevant on the question paper is strictly prohibited)",
            questions: [
                {
                    id: null,
                    question_type: "mcq",
                    question_text: "What is the time complexity of accessing an element by index in an Array?",
                    option_a: "O(1)",
                    option_b: "O(n)",
                    option_c: "O(log n)",
                    option_d: "O(n²)",
                    correct_option: "A",
                    marks: 2,
                },
                {
                    id: null,
                    question_type: "mcq",
                    question_text: "Which pointer does the last node of a Singly Linked List store?",
                    option_a: "Address of head node",
                    option_b: "NULL / nullptr",
                    option_c: "Address of previous node",
                    option_d: "Size of the list",
                    correct_option: "B",
                    marks: 2,
                },
                {
                    id: null,
                    question_type: "mcq",
                    question_text: "Write your Question 3 here (click any option badge to point the correct answer)...",
                    option_a: "First option",
                    option_b: "Second option",
                    option_c: "Third option",
                    option_d: "Fourth option",
                    correct_option: "C",
                    marks: 2,
                },
            ],
        };
    }

    function showStatus(msg, isError = false) {
        studioStatus.textContent = msg;
        studioStatus.className = `alert ${isError ? "error" : "success"}`;
    }

    function markDirty() {
        saveStatePill.textContent = "Unsaved edits";
        saveStatePill.className = "state-pill dirty";
    }

    function markSaved(label = "Saved ✓") {
        saveStatePill.textContent = label;
        saveStatePill.className = "state-pill saved";
    }

    function autoResizeTextarea(el) {
        el.style.height = "auto";
        el.style.height = `${el.scrollHeight}px`;
    }

    function updateTotals() {
        const mins = Math.max(1, Number(tplMinutes.value) || 15);
        if (!customDurationText) {
            tplDurationLabel.textContent = formatDurationLabel(mins * 60);
        }
        if (!customFullMarks) {
            const visibleQs =
                activeSetFilter === "ALL"
                    ? questions
                    : questions.filter((q) => (q.question_set || "A") === activeSetFilter);
            const total = visibleQs.reduce((sum, q) => sum + (Number(q.marks) || 0), 0);
            tplTotalMarks.textContent = total;
        }
    }

    // 1. Render Quiz Questions directly inside the CUB Paper Sheet (filtered by Set tab)
    function renderQuestions() {
        updateSetBarUI();
        const visibleEntries = questions
            .map((q, idx) => ({ q, idx }))
            .filter(({ q }) => activeSetFilter === "ALL" || (q.question_set || "A") === activeSetFilter);

        if (visibleEntries.length === 0) {
            const setLabel = activeSetFilter === "ALL" ? "this paper" : `Set ${activeSetFilter}`;
            questionsEditor.innerHTML = `<p class="muted" style="text-align: center; padding: 18px 0">No questions in ${setLabel} yet. Click "+ Add Quiz Question to Set ${getActiveTargetSet()}" below.</p>`;
            updateTotals();
            return;
        }

        const letters = [
            { key: "A", label: "a", field: "option_a" },
            { key: "B", label: "b", field: "option_b" },
            { key: "C", label: "c", field: "option_c" },
            { key: "D", label: "d", field: "option_d" },
        ];

        const distinctSetsCount = new Set(questions.map((q) => q.question_set || "A")).size;

        questionsEditor.innerHTML = visibleEntries
            .map(({ q, idx }, displayPos) => {
                const qSet = (q.question_set || "A").toUpperCase();
                const isWritten = q.question_type === "written";
                const optionsHtml = isWritten
                    ? `<div class="muted no-print" style="font-size: 12px; margin-top: 6px; font-family: 'Segoe UI', sans-serif">Written / Descriptive question (students get a full answer box)</div>`
                    : `<div class="opt-editor-grid">${letters
                          .map((opt) => {
                              const isCorrect = q.correct_option === opt.key;
                              return `
                            <div class="opt-editor-row ${isCorrect ? "is-correct" : ""}" data-opt="${opt.key}">
                                <button
                                    type="button"
                                    class="point-ans-btn"
                                    data-idx="${idx}"
                                    data-opt="${opt.key}"
                                    title="Click to mark (${opt.label}) as the correct answer"
                                >(${opt.label})</button>
                                <input
                                    type="text"
                                    class="opt-text-input"
                                    data-idx="${idx}"
                                    data-field="${opt.field}"
                                    value="${escapeHtml(q[opt.field] || "")}"
                                    placeholder="Type option ${opt.key}..."
                                />
                                <span class="correct-tag">✓ Correct</span>
                            </div>
                        `;
                          })
                          .join("")}</div>`;

                const imageBlock = q.image_url
                    ? `
                        <div class="paper-q-image-wrap">
                            <img src="${escapeHtml(q.image_url)}" alt="Question ${displayPos + 1} figure" class="paper-q-image" />
                            <button type="button" class="remove-q-img-btn no-print" data-idx="${idx}">Remove Image</button>
                        </div>
                    `
                    : "";

                const setTagHtml =
                    distinctSetsCount > 1 && activeSetFilter === "ALL"
                        ? `<span class="q-set-tag no-print">Set ${escapeHtml(qSet)}</span>`
                        : "";

                return `
                    <section class="paper-question q-editor-block" data-idx="${idx}">
                        <div class="q-block-tools no-print">
                            <select class="q-set-select" data-idx="${idx}" title="Assign question to Set A, B, C, or D">
                                <option value="A" ${qSet === "A" ? "selected" : ""}>Set A</option>
                                <option value="B" ${qSet === "B" ? "selected" : ""}>Set B</option>
                                <option value="C" ${qSet === "C" ? "selected" : ""}>Set C</option>
                                <option value="D" ${qSet === "D" ? "selected" : ""}>Set D</option>
                            </select>
                            <button type="button" class="q-tool-btn upload-img-btn" data-idx="${idx}" title="Upload diagram or image">+ Image</button>
                            <button type="button" class="q-tool-btn move-up-btn" data-idx="${idx}" title="Move up">&uarr;</button>
                            <button type="button" class="q-tool-btn move-down-btn" data-idx="${idx}" title="Move down">&darr;</button>
                            <button type="button" class="q-tool-btn dup-q-btn" data-idx="${idx}" title="Duplicate">Copy</button>
                            <button type="button" class="q-tool-btn danger del-q-btn" data-idx="${idx}" title="Remove">&times;</button>
                        </div>

                        <div class="paper-q-num editable-span" contenteditable="true" spellcheck="false">${displayPos + 1}.</div>

                        <div class="paper-q-body">
                            ${setTagHtml}
                            <textarea
                                class="paper-q-input"
                                rows="1"
                                data-idx="${idx}"
                                placeholder="Click to write Question ${displayPos + 1}..."
                            >${escapeHtml(q.question_text || "")}</textarea>

                            ${imageBlock}
                            <div class="written-sub-hint no-print" style="margin: 6px 0 8px">
                                <button type="button" class="subpart-chip upload-img-btn" data-idx="${idx}">${q.image_url ? "Change Image" : "+ Attach Image"}</button>
                            </div>
                            ${optionsHtml}
                        </div>

                        <div class="marks-inline-wrap no-print" title="Click to edit marks">
                            <span>(</span>
                            <input
                                type="number"
                                class="marks-inline-input"
                                data-idx="${idx}"
                                value="${q.marks || 2}"
                                min="1"
                                max="100"
                            />
                            <span>)</span>
                        </div>
                        <div class="paper-q-marks marks-print-only" data-print-marks="${idx}">(${q.marks || 2})</div>
                    </section>
                `;
            })
            .join("");

        questionsEditor.querySelectorAll(".paper-q-input").forEach(autoResizeTextarea);
        updateTotals();
    }

    // 2. Populate the CUB Paper from a Quiz Object (either Common Template or Saved Quiz)
    function loadPaperIntoEditor(paper, savedLabel) {
        customFullMarks = false;
        customDurationText = false;
        tplSchool.value = paper.school_name || "SCHOOL OF SCIENCE AND ENGINEERING";
        tplDept.value = paper.department_name || "Department of Computer Science and Engineering";
        tplTerm.value = paper.exam_term || "Quiz 01, Fall 2026";
        tplCourseCode.textContent = paper.course_code || "CSE-1303.1";
        tplTitle.textContent = paper.title || "Untitled Quiz";
        tplTeacher.textContent = paper.course_teacher || user.name;
        tplDate.textContent = paper.exam_date || getTodayFormatted();
        tplMinutes.value = Math.max(1, Math.round((Number(paper.default_time_sec) || 900) / 60));
        tplInstructions.value =
            paper.instructions ||
            "(Answer all questions. Figures in the right margin indicate full marks. Select the single best option for each question.)";

        autoResizeTextarea(tplInstructions);

        questions = (paper.questions || []).map((q) => ({
            id: q.id || null,
            question_type: q.question_type === "written" ? "written" : "mcq",
            question_text: q.question_text || "",
            image_url: q.image_url || null,
            question_set: (q.question_set || "A").toUpperCase(),
            option_a: q.option_a || "",
            option_b: q.option_b || "",
            option_c: q.option_c || "",
            option_d: q.option_d || "",
            correct_option: q.correct_option || "A",
            marks: Number(q.marks) || 2,
        }));

        renderQuestions();
        if (savedLabel) {
            saveStatePill.textContent = savedLabel;
            saveStatePill.className = "state-pill";
        }
    }

    // 3. Listen for All Header & Meta Edits (prevent Enter from breaking single-line spans)
    [tplSchool, tplDept, tplTerm, tplInstructions].forEach((el) => {
        el.addEventListener("input", () => {
            if (el === tplInstructions) autoResizeTextarea(el);
            markDirty();
        });
    });

    document.querySelectorAll("#cub-paper .editable-span").forEach((span) => {
        span.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
                e.preventDefault();
                span.blur();
            }
        });
        span.addEventListener("input", () => {
            if (span === tplTotalMarks) customFullMarks = true;
            if (span === tplDurationLabel) customDurationText = true;
            markDirty();
        });
    });

    tplMinutes.addEventListener("input", () => {
        customDurationText = false;
        updateTotals();
        markDirty();
    });

    // 4. Listen for Live Typing inside Questions, Options, and Marks
    questionsEditor.addEventListener("input", (e) => {
        const idx = Number(e.target.dataset.idx);
        if (Number.isNaN(idx) || !questions[idx]) return;

        if (e.target.classList.contains("paper-q-input")) {
            questions[idx].question_text = e.target.value;
            autoResizeTextarea(e.target);
        } else if (e.target.classList.contains("opt-text-input")) {
            const field = e.target.dataset.field;
            questions[idx][field] = e.target.value;
        } else if (e.target.classList.contains("marks-inline-input")) {
            const val = Math.max(1, Number(e.target.value) || 1);
            questions[idx].marks = val;
            const printMarksEl = questionsEditor.querySelector(`[data-print-marks="${idx}"]`);
            if (printMarksEl) printMarksEl.textContent = `(${val})`;
            updateTotals();
        }
        markDirty();
    });

    // 4b. Change Question Set (Set A / B / C / D) on any question
    questionsEditor.addEventListener("change", (e) => {
        if (!e.target.classList.contains("q-set-select")) return;
        const idx = Number(e.target.dataset.idx);
        if (Number.isNaN(idx) || !questions[idx]) return;
        questions[idx].question_set = e.target.value;
        renderQuestions();
        markDirty();
    });

    // 5. Handle Image Upload/Remove, Pointing Correct Answer & Question Reorder/Copy/Delete
    questionsEditor.addEventListener("click", (e) => {
        const uploadBtn = e.target.closest(".upload-img-btn");
        if (uploadBtn) {
            pendingImageIdx = Number(uploadBtn.dataset.idx);
            imagePicker.click();
            return;
        }

        const removeImgBtn = e.target.closest(".remove-q-img-btn");
        if (removeImgBtn) {
            const idx = Number(removeImgBtn.dataset.idx);
            questions[idx].image_url = null;
            renderQuestions();
            markDirty();
            return;
        }

        // Point Correct Answer (a/b/c/d badge click)
        const ansBtn = e.target.closest(".point-ans-btn");
        if (ansBtn) {
            const idx = Number(ansBtn.dataset.idx);
            const opt = ansBtn.dataset.opt;
            questions[idx].correct_option = opt;

            const block = ansBtn.closest(".q-editor-block");
            block.querySelectorAll(".opt-editor-row").forEach((row) => {
                row.classList.toggle("is-correct", row.dataset.opt === opt);
            });
            markDirty();
            return;
        }

        const delBtn = e.target.closest(".del-q-btn");
        if (delBtn) {
            const idx = Number(delBtn.dataset.idx);
            questions.splice(idx, 1);
            renderQuestions();
            markDirty();
            return;
        }

        const dupBtn = e.target.closest(".dup-q-btn");
        if (dupBtn) {
            const idx = Number(dupBtn.dataset.idx);
            const copy = { ...questions[idx], id: null };
            questions.splice(idx + 1, 0, copy);
            renderQuestions();
            markDirty();
            return;
        }

        const upBtn = e.target.closest(".move-up-btn");
        if (upBtn) {
            const idx = Number(upBtn.dataset.idx);
            if (idx > 0) {
                [questions[idx - 1], questions[idx]] = [questions[idx], questions[idx - 1]];
                renderQuestions();
                markDirty();
            }
            return;
        }

        const downBtn = e.target.closest(".move-down-btn");
        if (downBtn) {
            const idx = Number(downBtn.dataset.idx);
            if (idx < questions.length - 1) {
                [questions[idx + 1], questions[idx]] = [questions[idx], questions[idx + 1]];
                renderQuestions();
                markDirty();
            }
        }
    });

    // 6. Add New Quiz Question right onto the CUB Paper (assigned to active Set tab)
    addMcqBtn.addEventListener("click", () => {
        questions.push({
            id: null,
            question_type: "mcq",
            question_text: "",
            image_url: null,
            question_set: getActiveTargetSet(),
            option_a: "",
            option_b: "",
            option_c: "",
            option_d: "",
            correct_option: "A",
            marks: 2,
        });
        renderQuestions();
        markDirty();

        const inputs = questionsEditor.querySelectorAll(".paper-q-input");
        const lastInput = inputs[inputs.length - 1];
        if (lastInput) {
            lastInput.focus();
            lastInput.scrollIntoView({ behavior: "smooth", block: "center" });
        }
    });

    // 7. Toggle Answer Key Highlight (Student Paper Preview vs Teacher Answer Key)
    toggleKeyBtn.addEventListener("click", () => {
        showAnswerKey = !showAnswerKey;
        cubPaper.classList.toggle("hide-answer-key", !showAnswerKey);
        toggleKeyBtn.textContent = showAnswerKey ? "Answer Key: ON" : "Answer Key: OFF";
    });

    printBtn.addEventListener("click", () => {
        const code = tplCourseCode.textContent.trim() || "CUB";
        const title = tplTitle.textContent.trim() || "Quiz Paper";
        document.title = `${code} - ${title}`;
        window.print();
    });

    copyLiveCodeBtn.addEventListener("click", async () => {
        await navigator.clipboard.writeText(liveCode.textContent);
        copyLiveCodeBtn.textContent = "Copied!";
        setTimeout(() => (copyLiveCodeBtn.textContent = "Copy Code"), 1500);
    });

    // 8. Save Full CUB Quiz Paper to PostgreSQL (Create or Update)
    async function saveQuizPaper() {
        const payload = {
            school_name: tplSchool.value.trim(),
            department_name: tplDept.value.trim(),
            exam_term: tplTerm.value.trim(),
            course_code: tplCourseCode.textContent.trim(),
            title: tplTitle.textContent.trim(),
            course_teacher: tplTeacher.textContent.trim(),
            default_time_sec: Math.max(1, Number(tplMinutes.value) || 15) * 60,
            instructions: tplInstructions.value.trim(),
            theme_category: "CUB Quiz",
            questions,
        };

        savePaperBtn.disabled = true;
        savePaperBtn.textContent = "Saving...";

        try {
            const endpoint = currentQuizId ? `/faculty/quizzes/${currentQuizId}/paper` : "/faculty/quizzes/paper";
            const method = currentQuizId ? "PUT" : "POST";

            const data = await apiFetch(endpoint, {
                method,
                body: JSON.stringify(payload),
            });

            currentQuizId = data.quiz.id;
            questions = data.questions;
            renderQuestions();
            markSaved("Saved ✓");

            // Keep URL synced with saved quizId so refresh keeps the saved quiz
            const newUrl = `${window.location.pathname}?quizId=${currentQuizId}`;
            window.history.replaceState({}, "", newUrl);

            showStatus(`Saved CUB Quiz "${data.quiz.course_code}: ${data.quiz.title}" (${data.questions.length} questions).`);
            return data.quiz;
        } catch (err) {
            showStatus(err.message, true);
            return null;
        } finally {
            savePaperBtn.disabled = false;
            savePaperBtn.textContent = "Save Quiz";
        }
    }

    savePaperBtn.addEventListener("click", saveQuizPaper);

    // 9. Name, Save & Launch Live Timed Quiz Session Immediately
    launchQuizBtn.addEventListener("click", () => {
        const defaultName = `${tplTitle.textContent.trim()} — ${tplTerm.value.trim()}`;
        const defaultMins = Math.max(1, Number(tplMinutes.value) || 15);

        openLaunchExamModal({
            defaultName,
            defaultMinutes: defaultMins,
            onConfirm: async ({ session_title, time_limit_sec }) => {
                launchQuizBtn.disabled = true;
                launchQuizBtn.textContent = "Launching...";
                try {
                    const savedQuiz = await saveQuizPaper();
                    if (!savedQuiz) return;

                    const sessionData = await apiFetch("/faculty/exams/start", {
                        method: "POST",
                        body: JSON.stringify({
                            quiz_id: savedQuiz.id,
                            session_title,
                            time_limit_sec,
                            exam_date: tplDate.textContent.trim(),
                        }),
                    });

                    liveTitle.textContent = sessionData.session.session_title;
                    liveCode.textContent = sessionData.session.exam_code;
                    liveBanner.classList.remove("hidden");
                    showStatus(
                        `Live Quiz "${sessionData.session.session_title}" started! Share code ${sessionData.session.exam_code} with your students.`
                    );
                    window.scrollTo({ top: 0, behavior: "smooth" });
                } catch (err) {
                    showStatus(err.message, true);
                } finally {
                    launchQuizBtn.disabled = false;
                    launchQuizBtn.textContent = "Start Live Quiz";
                }
            },
        });
    });

    // 10. Initial Load: Either Load Existing Quiz or Open Common CUB Template
    async function init() {
        if (!currentQuizId) {
            loadPaperIntoEditor(getCommonQuizTemplate(), "Common Template");
            return;
        }

        try {
            const data = await apiFetch(`/faculty/quizzes/${currentQuizId}`);
            loadPaperIntoEditor(
                {
                    ...data.quiz,
                    questions: data.questions,
                },
                "Loaded Quiz"
            );
        } catch (err) {
            showStatus(err.message, true);
            loadPaperIntoEditor(getCommonQuizTemplate(), "Common Template");
        }
    }

    init();
}

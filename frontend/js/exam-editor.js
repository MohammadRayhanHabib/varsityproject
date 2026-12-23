const user = requireRole("faculty");

if (user) {
    const params = new URLSearchParams(window.location.search);
    let currentQuizId = Number(params.get("quizId")) || null;
    let lastFocusedTextarea = null;

    // Studio Toolbar Elements
    const saveStatePill = document.querySelector("#save-state-pill");
    const printBtn = document.querySelector("#print-btn");
    const savePaperBtn = document.querySelector("#save-paper-btn");
    const launchExamBtn = document.querySelector("#launch-exam-btn");
    const studioStatus = document.querySelector("#studio-status");
    const liveBanner = document.querySelector("#studio-live-banner");
    const liveTitle = document.querySelector("#live-title");
    const liveCode = document.querySelector("#live-code");
    const copyLiveCodeBtn = document.querySelector("#copy-live-code-btn");
    const symbolButtons = document.querySelector("#symbol-buttons");

    // Inline Editable CUB Paper Elements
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
    const questionsEditor = document.querySelector("#written-questions-editor");
    const addMultipartBtn = document.querySelector("#add-multipart-btn");
    const addSingleBtn = document.querySelector("#add-single-btn");
    const setTabs = document.querySelector("#set-tabs");
    const setSplitHint = document.querySelector("#set-split-hint");

    // In-memory list of Written Questions on the CUB Paper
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
            btn.textContent = s === "ALL" ? `All Sets (${questions.length})` : `Set ${s} (${counts[s]})`;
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
    }

    if (setTabs) {
        setTabs.addEventListener("click", (e) => {
            const btn = e.target.closest(".set-tab");
            if (!btn) return;
            activeSetFilter = btn.dataset.set || "ALL";
            renderQuestions();
        });
    }

    // Hidden file picker reused for attaching diagrams/images to any written question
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
        showStatus("Uploading diagram / image...");
        try {
            const url = await apiUploadImage(file);
            questions[targetIdx].image_url = url;
            renderQuestions();
            markDirty();
            showStatus(`Image attached to Question ${targetIdx + 1}! Click "Save Exam Paper" to keep changes.`);
        } catch (err) {
            showStatus(err.message, true);
        } finally {
            pendingImageIdx = null;
        }
    });

    // Common CUB Official Written Examination Template (modeled on CUB Final Examination paper)
    function getCommonWrittenTemplate() {
        return {
            school_name: "SCHOOL OF SCIENCE AND ENGINEERING",
            department_name: "Department of Computer Science and Engineering",
            exam_term: "Final Examination, Summer 2026",
            course_code: "CSE-1303.1",
            title: "Data Structures and Algorithms",
            course_teacher: user.name,
            exam_date: getTodayFormatted(),
            default_time_sec: 7200,
            instructions:
                "(There are Five questions. Answer Four of them. Figures in the right margin indicate full marks. Parts of the same questions are to be answered sequentially. The calculation steps have to be shown properly. Writing anything on the question paper is strictly prohibited)",
            questions: [
                {
                    id: null,
                    question_type: "written",
                    question_text:
                        "(a) Explain the difference between an Array and a Singly Linked List in terms of memory allocation and insertion complexity.\n(i) Insertion at the beginning\n(ii) Accessing the k-th element\n(b) Write a C++ function to insert a new node at the end of a Singly Linked List.",
                    marks: 10,
                },
                {
                    id: null,
                    question_type: "written",
                    question_text:
                        "(a) Trace Binary Search step-by-step on the sorted array A = [4, 9, 15, 22, 31, 47, 58] to find target = 31.\n(b) Why can't Binary Search run in O(log n) time on a standard Linked List? Justify your answer.",
                    marks: 10,
                },
                {
                    id: null,
                    question_type: "written",
                    question_text:
                        "(a) Click here to write part (a) of Question 3...\n(b) Click here to write part (b) of Question 3...",
                    marks: 10,
                },
                {
                    id: null,
                    question_type: "written",
                    question_text:
                        "(a) Click here to write part (a) of Question 4...\n(b) Click here to write part (b) of Question 4...",
                    marks: 10,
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
        const mins = Math.max(1, Number(tplMinutes.value) || 120);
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

    // Helper: detect next sub-part letter (a), (b), (c)... or Roman numeral (i), (ii), (iii)...
    function getNextLetterPart(text) {
        const letters = ["a", "b", "c", "d", "e", "f"];
        for (const ch of letters) {
            if (!new RegExp(`\\(${ch}\\)`).test(text)) return `(${ch}) `;
        }
        return "(g) ";
    }

    function getNextRomanPart(text) {
        const romans = ["i", "ii", "iii", "iv", "v"];
        for (const r of romans) {
            if (!new RegExp(`\\(${r}\\)`).test(text)) return `(${r}) `;
        }
        return "(vi) ";
    }

    // 1. Render Written Questions directly inside the CUB Paper Sheet (filtered by Set tab)
    function renderQuestions() {
        updateSetBarUI();
        const visibleEntries = questions
            .map((q, idx) => ({ q, idx }))
            .filter(({ q }) => activeSetFilter === "ALL" || (q.question_set || "A") === activeSetFilter);

        if (visibleEntries.length === 0) {
            const setLabel = activeSetFilter === "ALL" ? "this paper" : `Set ${activeSetFilter}`;
            questionsEditor.innerHTML = `<p class="muted" style="text-align: center; padding: 18px 0">No questions in ${setLabel} yet. Click "+ Add Multi-Part Question" below to add to Set ${getActiveTargetSet()}.</p>`;
            updateTotals();
            return;
        }

        const distinctSetsCount = new Set(questions.map((q) => q.question_set || "A")).size;

        questionsEditor.innerHTML = visibleEntries
            .map(({ q, idx }, displayPos) => {
                const qSet = (q.question_set || "A").toUpperCase();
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
                                class="paper-q-input written-q-input"
                                rows="2"
                                data-idx="${idx}"
                                placeholder="Click to type Question ${displayPos + 1} (press Enter for new lines)..."
                            >${escapeHtml(q.question_text || "")}</textarea>

                            ${imageBlock}

                            <div class="written-sub-hint no-print">
                                <button type="button" class="subpart-chip add-alpha-btn" data-idx="${idx}">+ Add sub-part (a)/(b)</button>
                                <button type="button" class="subpart-chip add-roman-btn" data-idx="${idx}">+ Add sub-item (i)/(ii)</button>
                                <button type="button" class="subpart-chip upload-img-btn" data-idx="${idx}">+ Attach Diagram / Image</button>
                            </div>
                        </div>

                        <div class="marks-inline-wrap no-print" title="Click to edit marks">
                            <span>(</span>
                            <input
                                type="number"
                                class="marks-inline-input"
                                data-idx="${idx}"
                                value="${q.marks || 10}"
                                min="1"
                                max="100"
                            />
                            <span>)</span>
                        </div>
                        <div class="paper-q-marks marks-print-only" data-print-marks="${idx}">(${q.marks || 10})</div>
                    </section>
                `;
            })
            .join("");

        questionsEditor.querySelectorAll(".paper-q-input").forEach(autoResizeTextarea);
        updateTotals();
    }

    // 2. Populate the CUB Paper from a Paper Object (Common Template or Saved Exam)
    function loadPaperIntoEditor(paper, savedLabel) {
        customFullMarks = false;
        customDurationText = false;
        tplSchool.value = paper.school_name || "SCHOOL OF SCIENCE AND ENGINEERING";
        tplDept.value = paper.department_name || "Department of Computer Science and Engineering";
        tplTerm.value = paper.exam_term || "Final Examination, Summer 2026";
        tplCourseCode.textContent = paper.course_code || "MATH-2161.1";
        tplTitle.textContent = paper.title || "Untitled Examination";
        tplTeacher.textContent = paper.course_teacher || user.name;
        tplDate.textContent = paper.exam_date || getTodayFormatted();
        tplMinutes.value = Math.max(1, Math.round((Number(paper.default_time_sec) || 7200) / 60));
        tplInstructions.value =
            paper.instructions ||
            "(There are Five questions. Answer Four of them. Figures in the right margin indicate full marks. Parts of the same questions are to be answered sequentially.)";

        autoResizeTextarea(tplInstructions);

        questions = (paper.questions || []).map((q) => ({
            id: q.id || null,
            question_type: "written",
            question_text: q.question_text || "",
            image_url: q.image_url || null,
            question_set: (q.question_set || "A").toUpperCase(),
            marks: Number(q.marks) || 10,
        }));

        renderQuestions();
        if (savedLabel) {
            saveStatePill.textContent = savedLabel;
            saveStatePill.className = "state-pill";
        }
    }

    // 3. Track focused textarea so Math Symbol toolbar inserts right at cursor
    questionsEditor.addEventListener("focusin", (e) => {
        if (e.target.classList.contains("paper-q-input")) {
            lastFocusedTextarea = e.target;
        }
    });

    symbolButtons.addEventListener("click", (e) => {
        const btn = e.target.closest(".sym-btn");
        if (!btn) return;
        const sym = btn.dataset.sym;

        const target = lastFocusedTextarea || questionsEditor.querySelector(".paper-q-input");
        if (!target) return;

        const start = target.selectionStart ?? target.value.length;
        const end = target.selectionEnd ?? target.value.length;
        target.value = target.value.slice(0, start) + sym + target.value.slice(end);

        const idx = Number(target.dataset.idx);
        if (!Number.isNaN(idx) && questions[idx]) {
            questions[idx].question_text = target.value;
        }

        target.focus();
        target.selectionStart = target.selectionEnd = start + sym.length;
        autoResizeTextarea(target);
        markDirty();
    });

    // 4. Listen for All Header & Meta Edits (prevent Enter from breaking single-line spans)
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

    // 5. Listen for Live Typing inside Questions & Marks
    questionsEditor.addEventListener("input", (e) => {
        const idx = Number(e.target.dataset.idx);
        if (Number.isNaN(idx) || !questions[idx]) return;

        if (e.target.classList.contains("paper-q-input")) {
            questions[idx].question_text = e.target.value;
            autoResizeTextarea(e.target);
        } else if (e.target.classList.contains("marks-inline-input")) {
            const val = Math.max(1, Number(e.target.value) || 1);
            questions[idx].marks = val;
            const printMarksEl = questionsEditor.querySelector(`[data-print-marks="${idx}"]`);
            if (printMarksEl) printMarksEl.textContent = `(${val})`;
            updateTotals();
        }
        markDirty();
    });

    // 5b. Change Question Set (Set A / B / C / D) on any question
    questionsEditor.addEventListener("change", (e) => {
        if (!e.target.classList.contains("q-set-select")) return;
        const idx = Number(e.target.dataset.idx);
        if (Number.isNaN(idx) || !questions[idx]) return;
        questions[idx].question_set = e.target.value;
        renderQuestions();
        markDirty();
    });

    // 6. Handle Image Upload/Remove, Sub-Part Insert, Reorder, Copy, Delete Buttons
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

        const alphaBtn = e.target.closest(".add-alpha-btn");
        if (alphaBtn) {
            const idx = Number(alphaBtn.dataset.idx);
            const cur = questions[idx].question_text || "";
            const nextPart = getNextLetterPart(cur);
            questions[idx].question_text = cur ? `${cur}\n${nextPart}` : nextPart;
            renderQuestions();
            markDirty();
            const ta = questionsEditor.querySelector(`.paper-q-input[data-idx="${idx}"]`);
            if (ta) {
                ta.focus();
                ta.selectionStart = ta.selectionEnd = ta.value.length;
            }
            return;
        }

        const romanBtn = e.target.closest(".add-roman-btn");
        if (romanBtn) {
            const idx = Number(romanBtn.dataset.idx);
            const cur = questions[idx].question_text || "";
            const nextPart = getNextRomanPart(cur);
            questions[idx].question_text = cur ? `${cur}\n${nextPart}` : nextPart;
            renderQuestions();
            markDirty();
            const ta = questionsEditor.querySelector(`.paper-q-input[data-idx="${idx}"]`);
            if (ta) {
                ta.focus();
                ta.selectionStart = ta.selectionEnd = ta.value.length;
            }
            return;
        }

        const delBtn = e.target.closest(".del-q-btn");
        if (delBtn) {
            questions.splice(Number(delBtn.dataset.idx), 1);
            renderQuestions();
            markDirty();
            return;
        }

        const dupBtn = e.target.closest(".dup-q-btn");
        if (dupBtn) {
            const idx = Number(dupBtn.dataset.idx);
            questions.splice(idx + 1, 0, { ...questions[idx], id: null });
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

    // 7. Add New Written Questions right onto the CUB Paper (assigned to active Set tab)
    function appendQuestion(templateText, marks) {
        questions.push({
            id: null,
            question_type: "written",
            question_text: templateText,
            image_url: null,
            question_set: getActiveTargetSet(),
            marks,
        });
        renderQuestions();
        markDirty();

        const inputs = questionsEditor.querySelectorAll(".paper-q-input");
        const lastInput = inputs[inputs.length - 1];
        if (lastInput) {
            lastInput.focus();
            lastInput.selectionStart = lastInput.selectionEnd = lastInput.value.length;
            lastInput.scrollIntoView({ behavior: "smooth", block: "center" });
        }
    }

    addMultipartBtn.addEventListener("click", () => {
        appendQuestion("(a) \n(b) ", 10);
    });

    addSingleBtn.addEventListener("click", () => {
        appendQuestion("", 5);
    });

    printBtn.addEventListener("click", () => {
        const code = tplCourseCode.textContent.trim() || "CUB";
        const title = tplTitle.textContent.trim() || "Examination Paper";
        document.title = `${code} - ${title}`;
        window.print();
    });

    copyLiveCodeBtn.addEventListener("click", async () => {
        await navigator.clipboard.writeText(liveCode.textContent);
        copyLiveCodeBtn.textContent = "Copied!";
        setTimeout(() => (copyLiveCodeBtn.textContent = "Copy Code"), 1500);
    });

    // 8. Save Full CUB Written Exam Paper to PostgreSQL
    async function saveExamPaper() {
        const payload = {
            school_name: tplSchool.value.trim(),
            department_name: tplDept.value.trim(),
            exam_term: tplTerm.value.trim(),
            course_code: tplCourseCode.textContent.trim(),
            title: tplTitle.textContent.trim(),
            course_teacher: tplTeacher.textContent.trim(),
            default_time_sec: Math.max(1, Number(tplMinutes.value) || 120) * 60,
            instructions: tplInstructions.value.trim(),
            theme_category: "CUB Official Paper",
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

            const newUrl = `${window.location.pathname}?quizId=${currentQuizId}`;
            window.history.replaceState({}, "", newUrl);

            showStatus(
                `Saved Written Exam Paper "${data.quiz.course_code}: ${data.quiz.title}" (${data.questions.length} questions).`
            );
            return data.quiz;
        } catch (err) {
            showStatus(err.message, true);
            return null;
        } finally {
            savePaperBtn.disabled = false;
            savePaperBtn.textContent = "Save Exam Paper";
        }
    }

    savePaperBtn.addEventListener("click", saveExamPaper);

    // 9. Name, Save & Launch Live Timed Written Exam Immediately
    launchExamBtn.addEventListener("click", () => {
        const defaultName = `${tplTitle.textContent.trim()} — ${tplTerm.value.trim()}`;
        const defaultMins = Math.max(1, Number(tplMinutes.value) || 120);

        openLaunchExamModal({
            defaultName,
            defaultMinutes: defaultMins,
            onConfirm: async ({ session_title, time_limit_sec }) => {
                launchExamBtn.disabled = true;
                launchExamBtn.textContent = "Launching...";
                try {
                    const savedPaper = await saveExamPaper();
                    if (!savedPaper) return;

                    const sessionData = await apiFetch("/faculty/exams/start", {
                        method: "POST",
                        body: JSON.stringify({
                            quiz_id: savedPaper.id,
                            session_title,
                            time_limit_sec,
                            exam_date: tplDate.textContent.trim(),
                        }),
                    });

                    liveTitle.textContent = sessionData.session.session_title;
                    liveCode.textContent = sessionData.session.exam_code;
                    liveBanner.classList.remove("hidden");
                    showStatus(
                        `Live Exam "${sessionData.session.session_title}" started! Share code ${sessionData.session.exam_code} with your students.`
                    );
                    window.scrollTo({ top: 0, behavior: "smooth" });
                } catch (err) {
                    showStatus(err.message, true);
                } finally {
                    launchExamBtn.disabled = false;
                    launchExamBtn.textContent = "Start Live Exam";
                }
            },
        });
    });

    // 10. Initial Load: Existing Written Paper or Common CUB Written Exam Template
    async function init() {
        if (!currentQuizId) {
            loadPaperIntoEditor(getCommonWrittenTemplate(), "Written Exam Template");
            return;
        }

        try {
            const data = await apiFetch(`/faculty/quizzes/${currentQuizId}`);
            loadPaperIntoEditor(
                {
                    ...data.quiz,
                    questions: data.questions,
                },
                "Loaded Paper"
            );
        } catch (err) {
            showStatus(err.message, true);
            loadPaperIntoEditor(getCommonWrittenTemplate(), "Written Exam Template");
        }
    }

    init();
}

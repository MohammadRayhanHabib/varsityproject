const user = requireRole("faculty");

if (user) {
    document.querySelector("#user-name").textContent = user.name;
    document.querySelector("#logout-btn").addEventListener("click", logout);

    const statusMsg = document.querySelector("#status-msg");
    const liveBanner = document.querySelector("#live-banner");
    const liveBannerTitle = document.querySelector("#live-banner-title");
    const liveBannerCode = document.querySelector("#live-banner-code");
    const copyCodeBtn = document.querySelector("#copy-code-btn");

    const themesGrid = document.querySelector("#themes-grid");
    const toggleImageExamBtn = document.querySelector("#toggle-image-exam-btn");
    const closeImageExamBtn = document.querySelector("#close-image-exam-btn");
    const imageExamForm = document.querySelector("#image-exam-form");
    const imgFileA = document.querySelector("#img-exam-file-a");
    const imgFileB = document.querySelector("#img-exam-file-b");
    const imgPreviewA = document.querySelector("#img-preview-a");
    const imgPreviewB = document.querySelector("#img-preview-b");
    const saveImageOnlyBtn = document.querySelector("#save-image-only-btn");
    const launchImageExamBtn = document.querySelector("#launch-image-exam-btn");

    const previewSection = document.querySelector("#paper-preview-section");
    const previewTitle = document.querySelector("#preview-title");
    const previewSheet = document.querySelector("#preview-paper-sheet");
    const printPreviewBtn = document.querySelector("#print-preview-btn");
    const closePreviewBtn = document.querySelector("#close-preview-btn");

    const editorSection = document.querySelector("#editor-section");
    const editorTitle = document.querySelector("#editor-title");
    const editorPreviewBtn = document.querySelector("#editor-preview-btn");
    const closeEditorBtn = document.querySelector("#close-editor-btn");
    const addQuestionForm = document.querySelector("#add-question-form");
    const qTypeSelect = document.querySelector("#q-type");
    const qMarksInput = document.querySelector("#q-marks");
    const mcqFields = document.querySelector("#mcq-fields");
    const mcqInputs = ["#q-a", "#q-b", "#q-c", "#q-d"].map((sel) => document.querySelector(sel));
    const questionsList = document.querySelector("#questions-list");

    const sessionsBody = document.querySelector("#sessions-body");

    let activeQuizId = null;
    let allThemes = [];
    let currentFilter = "all";
    let currentSearch = "";

    const paperSearchInput = document.querySelector("#paper-search");
    if (paperSearchInput) {
        paperSearchInput.addEventListener("input", () => {
            currentSearch = paperSearchInput.value.trim().toLowerCase();
            renderThemeCards();
        });
    }

    const filterBar = document.querySelector("#paper-filters");
    if (filterBar) {
        filterBar.addEventListener("click", (e) => {
            const btn = e.target.closest(".filter-pill");
            if (!btn) return;
            currentFilter = btn.dataset.filter || "all";
            filterBar.querySelectorAll(".filter-pill").forEach((b) => b.classList.toggle("active", b === btn));
            renderThemeCards();
        });
    }

    function showStatus(msg, isError = false) {
        statusMsg.textContent = msg;
        statusMsg.className = `alert ${isError ? "error" : "success"} no-print`;
    }

    function syncQuestionTypeUI() {
        const isMcq = qTypeSelect.value === "mcq";
        mcqFields.classList.toggle("hidden", !isMcq);
        mcqInputs.forEach((inp) => {
            inp.required = isMcq;
        });
        if (!qMarksInput.dataset.touched) {
            qMarksInput.value = isMcq ? 2 : 10;
        }
    }

    qTypeSelect.addEventListener("change", () => {
        delete qMarksInput.dataset.touched;
        syncQuestionTypeUI();
    });
    qMarksInput.addEventListener("input", () => {
        qMarksInput.dataset.touched = "1";
    });
    syncQuestionTypeUI();

    copyCodeBtn.addEventListener("click", async () => {
        await navigator.clipboard.writeText(liveBannerCode.textContent);
        copyCodeBtn.textContent = "Copied!";
        setTimeout(() => (copyCodeBtn.textContent = "Copy Code"), 1500);
    });

    toggleImageExamBtn.addEventListener("click", () => {
        imageExamForm.classList.toggle("hidden");
        if (!imageExamForm.classList.contains("hidden")) {
            document.querySelector("#img-exam-title").focus();
        }
    });

    closeImageExamBtn.addEventListener("click", () => {
        imageExamForm.classList.add("hidden");
    });

    function bindImagePreview(fileInput, imgEl) {
        fileInput.addEventListener("change", () => {
            const file = fileInput.files[0];
            if (!file) {
                imgEl.classList.add("hidden");
                imgEl.src = "";
                return;
            }
            const reader = new FileReader();
            reader.onload = () => {
                imgEl.src = reader.result;
                imgEl.classList.remove("hidden");
            };
            reader.readAsDataURL(file);
        });
    }
    bindImagePreview(imgFileA, imgPreviewA);
    bindImagePreview(imgFileB, imgPreviewB);

    printPreviewBtn.addEventListener("click", () => {
        window.print();
    });

    closePreviewBtn.addEventListener("click", () => {
        previewSection.classList.add("hidden");
    });

    editorPreviewBtn.addEventListener("click", () => {
        if (activeQuizId) openPaperPreview(activeQuizId);
    });

    closeEditorBtn.addEventListener("click", () => {
        editorSection.classList.add("hidden");
        activeQuizId = null;
    });

    // 1. Load & Render CUB Question Papers with Filter Tabs & Rich Cards
    function renderThemeCards() {
        const filtered = allThemes.filter((t) => {
            const isWritten = Number(t.written_count) > 0 && Number(t.mcq_count) === 0;
            if (currentFilter === "written" && !isWritten) return false;
            if (currentFilter === "mcq" && isWritten) return false;
            if (currentSearch) {
                const hay = `${t.title || ""} ${t.course_code || ""} ${t.exam_term || ""}`.toLowerCase();
                if (!hay.includes(currentSearch)) return false;
            }
            return true;
        });

        if (filtered.length === 0) {
            themesGrid.innerHTML = `<p class="muted">No papers in this category yet.</p>`;
            return;
        }

        themesGrid.innerHTML = filtered
            .map((t) => {
                const durationText = formatDurationLabel(t.default_time_sec);
                const badgeLabel = t.course_code || (t.is_draft_theme ? "Draft Theme" : t.theme_category);
                const isWrittenPaper = Number(t.written_count) > 0 && Number(t.mcq_count) === 0;
                const editorUrl = isWrittenPaper
                    ? `./exam-editor.html?quizId=${t.id}`
                    : `./quiz-editor.html?quizId=${t.id}`;
                const spineTag = isWrittenPaper ? "WRITTEN" : "MCQ";
                const cardIcon = isWrittenPaper
                    ? `<svg class="ico" viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>`
                    : `<svg class="ico" viewBox="0 0 24 24"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>`;

                return `
                    <article class="dossier-card ${isWrittenPaper ? "is-written" : ""}">
                        <div class="dossier-spine">
                            <span class="dossier-spine-ico">${cardIcon}</span>
                            <span class="dossier-spine-tag">${spineTag}</span>
                        </div>

                        <div class="dossier-body">
                            <div class="dossier-top-meta">
                                <span class="dossier-code">${escapeHtml(badgeLabel)}</span>
                                <span class="dossier-term">${escapeHtml(t.exam_term || t.description || "Official CUB paper")}</span>
                                ${
                                    Array.isArray(t.question_sets) && t.question_sets.length > 1
                                        ? `<span class="metric-set-pill">${t.question_sets.length} Sets (${escapeHtml(t.question_sets.join(", "))})</span>`
                                        : ""
                                }
                            </div>

                            <h3>${escapeHtml(t.title)}</h3>

                            <div class="dossier-specs">
                                <span class="metric-item">
                                    <svg class="ico" viewBox="0 0 24 24"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
                                    ${t.question_count} Questions
                                </span>
                                <span class="metric-dot" aria-hidden="true"></span>
                                <span class="metric-item">
                                    <svg class="ico" viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                                    ${t.total_marks} Marks
                                </span>
                                <span class="metric-dot" aria-hidden="true"></span>
                                <span class="metric-item">
                                    <svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                                    ${durationText}
                                </span>
                            </div>
                        </div>

                        <div class="dossier-actions">
                            <button
                                type="button"
                                class="btn small start-exam-btn"
                                data-id="${t.id}"
                                data-title="${escapeHtml(t.title)}"
                                data-term="${escapeHtml(t.exam_term || "")}"
                                data-time="${t.default_time_sec}"
                            >
                                <svg class="ico ico-sm" viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3"/></svg>
                                <span>Start Exam</span>
                            </button>
                            <div class="dossier-sub-actions">
                                <a href="${editorUrl}" class="btn outline small">Edit</a>
                                <button type="button" class="btn ghost small preview-paper-btn" data-id="${t.id}" title="Preview & Print A4 Paper">Preview</button>
                                ${
                                    !t.is_draft_theme
                                        ? `<button type="button" class="btn danger small del-paper-btn" data-id="${t.id}" data-title="${escapeHtml(t.title)}" title="Delete custom paper">&times;</button>`
                                        : ""
                                }
                            </div>
                        </div>
                    </article>
                `;
            })
            .join("");
    }

    async function loadThemes() {
        try {
            const data = await apiFetch("/faculty/themes");
            allThemes = data.themes || [];

            const statPapers = document.querySelector("#stat-papers");
            const navPapers = document.querySelector("#nav-papers-count");
            if (statPapers) statPapers.textContent = allThemes.length;
            if (navPapers) navPapers.textContent = allThemes.length;

            if (allThemes.length === 0) {
                themesGrid.innerHTML = `<p class="muted">No papers yet. Click "+ New Quiz Template" to create one.</p>`;
                return;
            }
            renderThemeCards();
        } catch (err) {
            showStatus(err.message, true);
        }
    }

    // 2. Upload Question Image(s) & Create / Launch Image Exam in 1 Click
    async function createImageExam(startImmediately) {
        const title = document.querySelector("#img-exam-title").value.trim();
        const courseCode = document.querySelector("#img-exam-code").value.trim() || "CSE-1303.1";
        const mins = Math.max(1, Number(document.querySelector("#img-exam-time").value) || 30);
        const fullMarks = Math.max(1, Number(document.querySelector("#img-exam-marks").value) || 20);
        const fileA = imgFileA.files[0];
        const fileB = imgFileB.files[0];

        if (!title) {
            showStatus("Please enter an Exam Name.", true);
            return;
        }
        if (!fileA) {
            showStatus("Please select a Question Paper Image (Set A) first.", true);
            return;
        }

        launchImageExamBtn.disabled = true;
        saveImageOnlyBtn.disabled = true;
        launchImageExamBtn.textContent = startImmediately ? "Uploading & Starting..." : "Saving...";

        try {
            showStatus("Uploading question paper image...");
            const urlA = await apiUploadImage(fileA);
            const questions = [
                {
                    question_type: "written",
                    question_set: "A",
                    question_text: "Follow the attached Question Paper image below. Click the image to zoom in.",
                    image_url: urlA,
                    marks: fullMarks,
                },
            ];

            if (fileB) {
                const urlB = await apiUploadImage(fileB);
                questions.push({
                    question_type: "written",
                    question_set: "B",
                    question_text: "Follow the attached Question Paper image below. Click the image to zoom in.",
                    image_url: urlB,
                    marks: fullMarks,
                });
            }

            const paperData = await apiFetch("/faculty/quizzes/paper", {
                method: "POST",
                body: JSON.stringify({
                    title,
                    course_code: courseCode,
                    course_teacher: user.name,
                    exam_term: "Image Question Paper",
                    default_time_sec: mins * 60,
                    theme_category: "Image Paper",
                    instructions:
                        "(Read the attached question paper image carefully. Tap/click the image to zoom. Submit before the timer ends to record attendance.)",
                    questions,
                }),
            });

            imageExamForm.reset();
            imgPreviewA.classList.add("hidden");
            imgPreviewB.classList.add("hidden");
            imageExamForm.classList.add("hidden");

            if (startImmediately) {
                const sessData = await apiFetch("/faculty/exams/start", {
                    method: "POST",
                    body: JSON.stringify({
                        quiz_id: paperData.quiz.id,
                        session_title: title,
                        time_limit_sec: mins * 60,
                    }),
                });
                liveBannerTitle.textContent = sessData.session.session_title;
                liveBannerCode.textContent = sessData.session.exam_code;
                liveBanner.classList.remove("hidden");
                showStatus(
                    `Image Exam "${sessData.session.session_title}" started! Share code ${sessData.session.exam_code} with students.`
                );
                await Promise.all([loadThemes(), loadSessions()]);
                window.scrollTo({ top: 0, behavior: "smooth" });
            } else {
                showStatus(`Saved Image Paper "${title}"! Click "Start Exam" whenever ready.`);
                await loadThemes();
            }
        } catch (err) {
            showStatus(err.message, true);
        } finally {
            launchImageExamBtn.disabled = false;
            saveImageOnlyBtn.disabled = false;
            launchImageExamBtn.textContent = "Upload & Start Live Exam";
        }
    }

    imageExamForm.addEventListener("submit", (e) => {
        e.preventDefault();
        createImageExam(true);
    });

    saveImageOnlyBtn.addEventListener("click", () => {
        createImageExam(false);
    });

    // 3. Handle Start Exam, Preview Paper & Questions clicks inside Themes Grid
    themesGrid.addEventListener("click", async (e) => {
        const startBtn = e.target.closest(".start-exam-btn");
        if (startBtn) {
            const quizId = Number(startBtn.dataset.id);
            const defaultMins = Math.max(1, Math.round(Number(startBtn.dataset.time) / 60));
            const suggestedName = startBtn.dataset.term
                ? `${startBtn.dataset.title} — ${startBtn.dataset.term}`
                : startBtn.dataset.title;

            openLaunchExamModal({
                defaultName: suggestedName,
                defaultMinutes: defaultMins,
                onConfirm: async ({ session_title, time_limit_sec }) => {
                    startBtn.disabled = true;
                    try {
                        const data = await apiFetch("/faculty/exams/start", {
                            method: "POST",
                            body: JSON.stringify({
                                quiz_id: quizId,
                                session_title,
                                time_limit_sec,
                            }),
                        });
                        liveBannerTitle.textContent = data.session.session_title;
                        liveBannerCode.textContent = data.session.exam_code;
                        liveBanner.classList.remove("hidden");
                        showStatus(
                            `Exam "${data.session.session_title}" started! Share code ${data.session.exam_code} with your students.`
                        );
                        await loadSessions();
                        window.scrollTo({ top: 0, behavior: "smooth" });
                    } catch (err) {
                        showStatus(err.message, true);
                    } finally {
                        startBtn.disabled = false;
                    }
                },
            });
            return;
        }

        const previewBtn = e.target.closest(".preview-paper-btn");
        if (previewBtn) {
            openPaperPreview(Number(previewBtn.dataset.id));
            return;
        }

        const editBtn = e.target.closest(".edit-quiz-btn");
        if (editBtn) {
            openEditor(Number(editBtn.dataset.id));
            return;
        }

        const delPaperBtn = e.target.closest(".del-paper-btn");
        if (delPaperBtn) {
            if (!confirm(`Delete "${delPaperBtn.dataset.title}" permanently?`)) return;
            try {
                await apiFetch(`/faculty/quizzes/${delPaperBtn.dataset.id}`, { method: "DELETE" });
                showStatus(`Deleted paper "${delPaperBtn.dataset.title}".`);
                await loadThemes();
            } catch (err) {
                showStatus(err.message, true);
            }
        }
    });

    // 4. Open Live Printable CUB Question Paper Preview
    async function openPaperPreview(quizId) {
        try {
            const data = await apiFetch(`/faculty/quizzes/${quizId}`);
            const quiz = data.quiz;
            const totalMarks = data.questions.reduce((sum, q) => sum + q.marks, 0);

            previewTitle.textContent = `CUB Paper Preview — ${quiz.course_code || ""}: ${quiz.title}`;

            const headerHtml = buildCubHeaderHtml({
                ...quiz,
                total_marks: totalMarks,
            });

            const bodyHtml =
                data.questions.length === 0
                    ? `<p class="muted" style="text-align: center; padding: 20px 0">No questions added yet.</p>`
                    : `<div class="paper-questions">${data.questions
                          .map((q, idx) => {
                              let optionsHtml = "";
                              if (q.question_type !== "written") {
                                  optionsHtml = `
                                      <div class="paper-options">
                                          <div class="paper-option-preview"><strong>(a)</strong> ${escapeHtml(q.option_a)}</div>
                                          <div class="paper-option-preview"><strong>(b)</strong> ${escapeHtml(q.option_b)}</div>
                                          <div class="paper-option-preview"><strong>(c)</strong> ${escapeHtml(q.option_c)}</div>
                                          <div class="paper-option-preview"><strong>(d)</strong> ${escapeHtml(q.option_d)}</div>
                                      </div>
                                  `;
                              }

                              const imgHtml = q.image_url
                                  ? `<div class="paper-q-image-wrap"><img src="${escapeHtml(q.image_url)}" alt="Question ${idx + 1} figure" class="paper-q-image" /></div>`
                                  : "";

                              return `
                                  <section class="paper-question">
                                      <div class="paper-q-num">${idx + 1}.</div>
                                      <div class="paper-q-body">
                                          <div class="paper-q-text">${escapeHtml(q.question_text)}</div>
                                          ${imgHtml}
                                          ${optionsHtml}
                                      </div>
                                      <div class="paper-q-marks">(${q.marks})</div>
                                  </section>
                              `;
                          })
                          .join("")}</div>`;

            previewSheet.innerHTML = headerHtml + bodyHtml;
            previewSection.classList.remove("hidden");
            previewSection.scrollIntoView({ behavior: "smooth" });
        } catch (err) {
            showStatus(err.message, true);
        }
    }

    // 5. Open Question Editor for a Quiz/Paper
    async function openEditor(quizId) {
        activeQuizId = quizId;
        try {
            const data = await apiFetch(`/faculty/quizzes/${quizId}`);
            const prefix = data.quiz.course_code ? `${data.quiz.course_code}: ` : "";
            editorTitle.textContent = `Questions — ${prefix}${data.quiz.title}`;
            editorSection.classList.remove("hidden");

            if (data.questions.length === 0) {
                questionsList.innerHTML = `<p class="muted">No questions yet. Add your first question above.</p>`;
            } else {
                questionsList.innerHTML = data.questions
                    .map((q, i) => {
                        const typeBadge =
                            q.question_type === "written"
                                ? `<span class="badge faculty">Written</span>`
                                : `<span class="badge">MCQ</span>`;

                        const optionsBlock =
                            q.question_type === "written"
                                ? ""
                                : `
                                    <div class="options-mini">
                                        <span class="${q.correct_option === "A" ? "correct" : ""}">A: ${escapeHtml(q.option_a)}</span>
                                        <span class="${q.correct_option === "B" ? "correct" : ""}">B: ${escapeHtml(q.option_b)}</span>
                                        <span class="${q.correct_option === "C" ? "correct" : ""}">C: ${escapeHtml(q.option_c)}</span>
                                        <span class="${q.correct_option === "D" ? "correct" : ""}">D: ${escapeHtml(q.option_d)}</span>
                                    </div>
                                `;

                        const imgPreview = q.image_url
                            ? `<div class="paper-q-image-wrap"><img src="${escapeHtml(q.image_url)}" alt="Question ${i + 1} figure" class="paper-q-image" /></div>`
                            : "";

                        return `
                            <div class="question-item">
                                <div class="question-item-top">
                                    <div>
                                        <div style="margin-bottom: 6px">${typeBadge} <strong>Question ${i + 1} (${q.marks} marks)</strong></div>
                                        <div class="question-item-text">${escapeHtml(q.question_text)}</div>
                                        ${imgPreview}
                                    </div>
                                    <button type="button" class="btn danger small del-q-btn" data-qid="${q.id}">Delete</button>
                                </div>
                                ${optionsBlock}
                            </div>
                        `;
                    })
                    .join("");
            }
            editorSection.scrollIntoView({ behavior: "smooth" });
        } catch (err) {
            showStatus(err.message, true);
        }
    }

    // 6. Add Question (Written or MCQ) to Active Paper
    addQuestionForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!activeQuizId) return;

        const qType = qTypeSelect.value;
        const payload = {
            question_type: qType,
            question_text: document.querySelector("#q-text").value.trim(),
            marks: Number(qMarksInput.value) || (qType === "written" ? 10 : 2),
        };

        if (qType === "mcq") {
            payload.option_a = document.querySelector("#q-a").value.trim();
            payload.option_b = document.querySelector("#q-b").value.trim();
            payload.option_c = document.querySelector("#q-c").value.trim();
            payload.option_d = document.querySelector("#q-d").value.trim();
            payload.correct_option = document.querySelector("#q-correct").value;
        }

        try {
            await apiFetch(`/faculty/quizzes/${activeQuizId}/questions`, {
                method: "POST",
                body: JSON.stringify(payload),
            });
            addQuestionForm.reset();
            qTypeSelect.value = qType;
            delete qMarksInput.dataset.touched;
            syncQuestionTypeUI();
            await openEditor(activeQuizId);
            await loadThemes();
            showStatus(`${qType === "written" ? "Written" : "MCQ"} question added to CUB paper!`);
        } catch (err) {
            showStatus(err.message, true);
        }
    });

    // 7. Delete Question
    questionsList.addEventListener("click", async (e) => {
        const delBtn = e.target.closest(".del-q-btn");
        if (!delBtn) return;
        try {
            await apiFetch(`/faculty/questions/${delBtn.dataset.qid}`, { method: "DELETE" });
            await openEditor(activeQuizId);
            await loadThemes();
            showStatus("Question deleted.");
        } catch (err) {
            showStatus(err.message, true);
        }
    });

    // 8. Load Live & Past Exam Sessions
    async function loadSessions() {
        try {
            const data = await apiFetch("/faculty/exams");
            const activeCount = data.sessions.filter((s) => s.status === "active").length;
            const totalSubs = data.sessions.reduce((sum, s) => sum + (Number(s.submitted_count) || 0), 0);
            const statActive = document.querySelector("#stat-active");
            const statSessions = document.querySelector("#stat-sessions");
            const statSubs = document.querySelector("#stat-submissions");
            const navSessions = document.querySelector("#nav-sessions-count");
            if (statActive) statActive.textContent = activeCount;
            if (statSessions) statSessions.textContent = data.sessions.length;
            if (statSubs) statSubs.textContent = totalSubs;
            if (navSessions) navSessions.textContent = data.sessions.length;

            if (data.sessions.length === 0) {
                sessionsBody.innerHTML = `<div class="empty-rail-card">No exam sessions started yet. Click <strong>Start Exam</strong> on any dossier to launch one.</div>`;
                return;
            }

            sessionsBody.innerHTML = data.sessions
                .map((s) => {
                    const endBtn =
                        s.status === "active"
                            ? `<button type="button" class="btn danger small end-exam-btn" data-id="${s.id}">End</button>`
                            : "";
                    const pubBadge = s.results_published
                        ? `<span class="publish-pill published-state">Published</span>`
                        : `<span class="publish-pill hidden-state">Hidden</span>`;
                    const pubBtn = s.results_published
                        ? `<button type="button" class="btn outline small toggle-pub-row-btn" data-id="${s.id}" data-pub="false">Hide Marks</button>`
                        : `<button type="button" class="btn gold small toggle-pub-row-btn" data-id="${s.id}" data-pub="true">Publish Marks</button>`;
                    const statusLabel = s.status === "active" ? "Live" : "Ended";
                    const courseSub = s.course_code
                        ? `<div class="session-card-course">${escapeHtml(s.course_code)}</div>`
                        : "";
                    return `
                        <article class="session-card">
                            <div class="session-card-head">
                                <div>
                                    <div class="session-card-title">${escapeHtml(s.session_title)}</div>
                                    ${courseSub}
                                </div>
                                <span class="badge ${s.status === "active" ? "active" : "ended"}">${statusLabel}</span>
                            </div>

                            <div class="session-telemetry">
                                <div class="sess-cell">
                                    <span class="sess-cell-label">Exam Code</span>
                                    <div class="sess-code-row">
                                        <span class="code-chip">${escapeHtml(s.exam_code)}</span>
                                        <button type="button" class="copy-mini-btn" data-code="${escapeHtml(s.exam_code)}" title="Copy code">Copy</button>
                                    </div>
                                </div>
                                <div class="sess-cell">
                                    <span class="sess-cell-label">Submitted</span>
                                    <span class="sess-sub-val">${s.submitted_count} / ${s.participant_count}</span>
                                </div>
                                <div class="sess-cell">
                                    <span class="sess-cell-label">Marks</span>
                                    ${pubBadge}
                                </div>
                            </div>

                            <div class="session-card-actions">
                                <a href="./marksheet.html?sessionId=${s.id}" class="btn small open-ms-btn">Open Marksheet &rarr;</a>
                                ${pubBtn}
                                ${endBtn}
                            </div>
                        </article>
                    `;
                })
                .join("");
        } catch (err) {
            showStatus(err.message, true);
        }
    }

    // 9. End Exam, Copy Code & Publish Marks Actions
    sessionsBody.addEventListener("click", async (e) => {
        const copyBtn = e.target.closest(".copy-mini-btn");
        if (copyBtn) {
            try {
                await navigator.clipboard.writeText(copyBtn.dataset.code || "");
                copyBtn.textContent = "Copied";
                setTimeout(() => (copyBtn.textContent = "Copy"), 1400);
            } catch {
                showStatus(`Exam code: ${copyBtn.dataset.code}`);
            }
            return;
        }

        const endBtn = e.target.closest(".end-exam-btn");
        if (endBtn) {
            try {
                await apiFetch(`/faculty/exams/${endBtn.dataset.id}/end`, { method: "POST" });
                showStatus("Exam session ended.");
                await loadSessions();
            } catch (err) {
                showStatus(err.message, true);
            }
            return;
        }

        const pubRowBtn = e.target.closest(".toggle-pub-row-btn");
        if (pubRowBtn) {
            const sessionId = Number(pubRowBtn.dataset.id);
            const nextPublished = pubRowBtn.dataset.pub === "true";
            pubRowBtn.disabled = true;
            try {
                await apiFetch(`/faculty/exams/${sessionId}/publish`, {
                    method: "POST",
                    body: JSON.stringify({ published: nextPublished }),
                });
                showStatus(
                    nextPublished
                        ? "Marks published! Students can now see their scores."
                        : "Marks hidden from students."
                );
                await loadSessions();
            } catch (err) {
                showStatus(err.message, true);
            } finally {
                pubRowBtn.disabled = false;
            }
            return;
        }
    });

    loadThemes();
    loadSessions();
}

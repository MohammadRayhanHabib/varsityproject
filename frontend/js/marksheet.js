const user = requireRole("faculty");

if (user) {
    document.querySelector("#user-name").textContent = user.name;
    document.querySelector("#logout-btn").addEventListener("click", logout);

    const params = new URLSearchParams(window.location.search);
    const sessionId = Number(params.get("sessionId"));

    const statusEl = document.querySelector("#ms-status");
    const titleEl = document.querySelector("#ms-title");
    const metaLine = document.querySelector("#ms-meta-line");
    const publishPill = document.querySelector("#ms-publish-pill");
    const togglePublishBtn = document.querySelector("#toggle-publish-btn");
    const refreshBtn = document.querySelector("#refresh-btn");
    const exportCsvBtn = document.querySelector("#export-csv-btn");
    const printMsBtn = document.querySelector("#print-ms-btn");
    const summaryStrip = document.querySelector("#ms-summary-strip");
    const countBadge = document.querySelector("#ms-count-badge");
    const searchInput = document.querySelector("#ms-search");
    const filterPills = document.querySelector("#ms-status-filters");
    const tableBody = document.querySelector("#ms-table-body");

    // Sleek View Script Modal
    const backdrop = document.querySelector("#script-modal-backdrop");
    const closeBtn = document.querySelector("#sm-close-btn");
    const printScriptBtn = document.querySelector("#sm-print-btn");
    const smAvatar = document.querySelector("#sm-avatar");
    const smName = document.querySelector("#sm-name");
    const smId = document.querySelector("#sm-id");
    const smSet = document.querySelector("#sm-set");
    const smSub = document.querySelector("#sm-sub");
    const smScoreBox = document.querySelector("#sm-score-box");
    const smAnswers = document.querySelector("#sm-answers");
    const smGradeForm = document.querySelector("#sm-grade-form");
    const smFooter = document.querySelector("#sm-footer");
    const smSaveBtn = document.querySelector("#sm-save-btn");

    let marksheetData = null;
    let currentFilter = "all";
    let currentSearch = "";
    let activeAttemptId = null;

    function showStatus(msg, isError = false) {
        statusEl.textContent = msg;
        statusEl.className = `alert ${isError ? "error" : "success"} no-print`;
    }

    function getInitials(name) {
        const parts = String(name || "ST").trim().split(/\s+/).filter(Boolean);
        if (parts.length === 0) return "ST";
        if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
        return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }

    function closeModal() {
        backdrop.classList.add("hidden");
        document.body.classList.remove("no-scroll", "printing-script");
        activeAttemptId = null;
    }

    closeBtn.addEventListener("click", closeModal);
    backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) closeModal();
    });
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && activeAttemptId) closeModal();
    });

    printMsBtn.addEventListener("click", () => {
        document.body.classList.remove("printing-script");
        window.print();
    });

    printScriptBtn.addEventListener("click", () => {
        document.body.classList.add("printing-script");
        window.print();
        setTimeout(() => document.body.classList.remove("printing-script"), 500);
    });

    refreshBtn.addEventListener("click", () => loadMarksheet());

    searchInput.addEventListener("input", () => {
        currentSearch = searchInput.value.trim().toLowerCase();
        renderRows();
    });

    filterPills.addEventListener("click", (e) => {
        const btn = e.target.closest(".ms-pill");
        if (!btn) return;
        currentFilter = btn.dataset.filter || "all";
        filterPills.querySelectorAll(".ms-pill").forEach((b) => b.classList.toggle("active", b === btn));
        renderRows();
    });

    togglePublishBtn.addEventListener("click", async () => {
        if (!marksheetData) return;
        const nextPublished = !Boolean(marksheetData.session.results_published);
        togglePublishBtn.disabled = true;
        try {
            await apiFetch(`/faculty/exams/${sessionId}/publish`, {
                method: "POST",
                body: JSON.stringify({ published: nextPublished }),
            });
            showStatus(
                nextPublished
                    ? "Marks published! Students can now see their scores on their dashboard."
                    : "Marks hidden from students."
            );
            await loadMarksheet();
        } catch (err) {
            showStatus(err.message, true);
        } finally {
            togglePublishBtn.disabled = false;
        }
    });

    exportCsvBtn.addEventListener("click", () => {
        if (!marksheetData) return;
        const { session, results } = marksheetData;
        const headers = ["Rank", "Student ID", "Student Name", "Email", "Set", "Marks", "Full Marks", "Percentage", "Time Taken", "Status"];
        const csvLines = [headers.join(",")];
        results.forEach((r, i) => {
            const mins = r.duration_sec != null ? `${Math.floor(r.duration_sec / 60)}m ${r.duration_sec % 60}s` : "-";
            const statusText = r.status === "submitted" ? (r.on_time ? "On Time" : "Late") : r.status;
            const row = [
                i + 1,
                r.student_id || "-",
                r.name,
                r.email,
                `Set ${r.assigned_set || "A"}`,
                r.score,
                r.total_marks,
                `${r.percentage}%`,
                mins,
                statusText,
            ].map((val) => `"${String(val).replace(/"/g, '""')}"`);
            csvLines.push(row.join(","));
        });
        const blob = new Blob([csvLines.join("\n")], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${(session.session_title || "exam").replace(/[^a-z0-9]+/gi, "_")}_marksheet.csv`;
        a.click();
        URL.revokeObjectURL(url);
    });

    function renderRows() {
        if (!marksheetData) return;
        const { summary, results } = marksheetData;

        const filtered = results.filter((r) => {
            if (currentFilter === "on_time" && !r.on_time) return false;
            if (currentFilter === "late" && !(r.status === "expired" || (r.status === "submitted" && !r.on_time))) return false;
            if (currentFilter === "in_progress" && r.status !== "in_progress") return false;
            if (currentSearch) {
                const hay = `${r.name || ""} ${r.student_id || ""} ${r.email || ""}`.toLowerCase();
                if (!hay.includes(currentSearch)) return false;
            }
            return true;
        });

        countBadge.textContent = `${filtered.length} of ${results.length}`;

        if (filtered.length === 0) {
            tableBody.innerHTML = `<tr><td colspan="9" class="muted" style="text-align: center; padding: 28px">No matching students found.</td></tr>`;
            return;
        }

        tableBody.innerHTML = filtered
            .map((r) => {
                const rank = results.indexOf(r) + 1;
                const barCls = r.percentage >= 70 ? "high" : r.percentage >= 40 ? "mid" : "low";
                const timeText =
                    r.duration_sec != null
                        ? `${Math.floor(r.duration_sec / 60)}m ${r.duration_sec % 60}s`
                        : "In exam";

                let statusBadge = `<span class="badge">In Exam</span>`;
                if (r.status === "submitted") {
                    statusBadge = r.on_time
                        ? `<span class="badge active">On Time</span>`
                        : `<span class="badge faculty">Late</span>`;
                } else if (r.status === "expired") {
                    statusBadge = `<span class="badge faculty">Time Over</span>`;
                }

                return `
                    <tr>
                        <td><span class="rank-num ${rank === 1 ? "top-1" : ""}">#${rank}</span></td>
                        <td><span class="id-pill">${escapeHtml(r.student_id || "N/A")}</span></td>
                        <td>
                            <div class="stu-cell">
                                <span class="stu-avatar">${escapeHtml(getInitials(r.name))}</span>
                                <div>
                                    <div style="font-weight: 700; color: var(--sn-ink)">${escapeHtml(r.name)}</div>
                                    <div class="muted" style="font-size: 12px">${escapeHtml(r.email)}</div>
                                </div>
                            </div>
                        </td>
                        <td><span class="badge">Set ${escapeHtml(r.assigned_set || "A")}</span></td>
                        <td><strong>${r.score} / ${r.total_marks}</strong></td>
                        <td>
                            <div class="pct-bar-wrap">
                                <div class="pct-track"><div class="pct-fill ${barCls}" style="width: ${Math.min(100, Math.max(0, r.percentage))}%"></div></div>
                                <strong style="font-size: 12.5px; min-width: 34px">${r.percentage}%</strong>
                            </div>
                        </td>
                        <td class="muted">${timeText}</td>
                        <td>${statusBadge}</td>
                        <td class="no-print" style="text-align: right">
                            <button type="button" class="btn outline small open-script-btn" data-attempt="${r.attempt_id}">
                                ${summary.has_written ? "Grade Script" : "View Script"}
                            </button>
                        </td>
                    </tr>
                `;
            })
            .join("");
    }

    async function loadMarksheet() {
        if (!sessionId) {
            window.location.href = "./faculty-dashboard.html";
            return;
        }
        try {
            const data = await apiFetch(`/faculty/exams/${sessionId}/results`);
            marksheetData = data;
            const { session, summary } = data;
            const durationLimit = formatDurationLabel(session.time_limit_sec);
            const isPublished = Boolean(session.results_published);
            const setsText =
                Array.isArray(summary.question_sets) && summary.question_sets.length > 1
                    ? ` &bull; Sets: <strong>${escapeHtml(summary.question_sets.join(", "))}</strong>`
                    : "";

            document.title = `Marksheet — ${session.session_title}`;
            titleEl.textContent = session.session_title;
            metaLine.innerHTML = `Code: <strong>${escapeHtml(session.exam_code)}</strong>${
                session.course_code ? ` &bull; ${escapeHtml(session.course_code)}` : ""
            } &bull; ${escapeHtml(durationLimit)} &bull; Full Marks: <strong>${summary.full_marks}</strong>${setsText} &bull; ${escapeHtml(
                session.status.toUpperCase()
            )}`;

            publishPill.className = `pub-pill ${isPublished ? "is-published" : "is-hidden"}`;
            publishPill.textContent = isPublished ? "Published to Students" : "Marks Hidden";

            togglePublishBtn.className = `btn small ${isPublished ? "outline" : "purple"}`;
            togglePublishBtn.textContent = isPublished ? "Hide Marks" : "Publish Marks";

            summaryStrip.innerHTML = `
                <div class="ms-sum-cell">
                    <span class="ms-sum-label">Students</span>
                    <span class="ms-sum-val">${summary.total_students} <small>(${summary.submitted_count} submitted)</small></span>
                </div>
                <div class="ms-sum-cell">
                    <span class="ms-sum-label">On Time</span>
                    <span class="ms-sum-val">${summary.on_time_count} <small>/ ${summary.total_students}</small></span>
                </div>
                <div class="ms-sum-cell">
                    <span class="ms-sum-label">Class Average</span>
                    <span class="ms-sum-val">${summary.average_score} <small>/ ${summary.full_marks} (${summary.average_pct}%)</small></span>
                </div>
                <div class="ms-sum-cell">
                    <span class="ms-sum-label">Highest / Lowest</span>
                    <span class="ms-sum-val">${summary.highest_score} <small>/ ${summary.lowest_score}</small></span>
                </div>
            `;

            renderRows();
        } catch (err) {
            showStatus(err.message, true);
        }
    }

    tableBody.addEventListener("click", (e) => {
        const btn = e.target.closest(".open-script-btn");
        if (btn) openScriptModal(Number(btn.dataset.attempt));
    });

    async function openScriptModal(attemptId) {
        activeAttemptId = attemptId;
        try {
            const data = await apiFetch(`/faculty/attempts/${attemptId}/script`);
            const { attempt, answers } = data;
            const hasWritten = answers.some((a) => a.question_type === "written");
            const pct = attempt.total_marks > 0 ? Math.round((attempt.score / attempt.total_marks) * 100) : 0;
            const durText =
                attempt.duration_sec != null
                    ? `${Math.floor(attempt.duration_sec / 60)}m ${attempt.duration_sec % 60}s`
                    : "In progress";

            smAvatar.textContent = getInitials(attempt.student_name);
            smName.textContent = attempt.student_name;
            smId.textContent = attempt.student_id || "No ID";
            smSet.textContent = `Set ${attempt.assigned_set || "A"}`;
            smSub.textContent = `${attempt.email} • Time: ${durText} • ${attempt.session_title}`;
            smScoreBox.textContent = `${attempt.score} / ${attempt.total_marks} • ${pct}%`;

            smAnswers.innerHTML = answers
                .map((a, idx) => {
                    const imgHtml = a.image_url
                        ? `<img src="${escapeHtml(a.image_url)}" class="sm-q-img" alt="Question figure" />`
                        : "";

                    if (a.question_type === "written") {
                        return `
                            <div class="sm-q-card">
                                <div class="sm-q-head">
                                    <span class="sm-q-num">Question ${idx + 1} &bull; Written</span>
                                    <span class="sm-q-badge neutral">${a.marks_awarded || 0} / ${a.marks} marks</span>
                                </div>
                                <div class="sm-q-text">${escapeHtml(a.question_text)}</div>
                                ${imgHtml}
                                <div class="sm-written-box">${
                                    (a.written_answer || "").trim()
                                        ? escapeHtml(a.written_answer)
                                        : "<em class='muted'>No typed answer (attended / offline script)</em>"
                                }</div>
                                <div class="sm-grade-bar no-print">
                                    <label for="sm_grade_${a.question_id}"><strong>Award Marks</strong> <span class="muted">(0 – ${a.marks})</span></label>
                                    <div style="display:flex;align-items:center;gap:8px">
                                        <input
                                            type="number"
                                            id="sm_grade_${a.question_id}"
                                            class="sm-grade-input"
                                            data-qid="${a.question_id}"
                                            min="0"
                                            max="${a.marks}"
                                            value="${a.marks_awarded || 0}"
                                        />
                                        <span class="muted" style="font-weight:700">/ ${a.marks}</span>
                                    </div>
                                </div>
                            </div>
                        `;
                    }

                    const opts = [
                        { key: "A", label: "(a)", text: a.option_a },
                        { key: "B", label: "(b)", text: a.option_b },
                        { key: "C", label: "(c)", text: a.option_c },
                        { key: "D", label: "(d)", text: a.option_d },
                    ];

                    const optsHtml = opts
                        .map((o) => {
                            const chosen = a.selected_option === o.key;
                            const right = a.correct_option === o.key;
                            let cls = "";
                            let pill = "";
                            if (right && chosen) {
                                cls = "is-right";
                                pill = `<span class="sm-opt-pill">✓ Correct</span>`;
                            } else if (right) {
                                cls = "is-right";
                                pill = `<span class="sm-opt-pill">✓ Answer</span>`;
                            } else if (chosen) {
                                cls = "is-wrong";
                                pill = `<span class="sm-opt-pill">✕ Selected</span>`;
                            }
                            return `
                                <div class="sm-opt ${cls}">
                                    <span><strong>${o.label}</strong> ${escapeHtml(o.text || "")}</span>
                                    ${pill}
                                </div>
                            `;
                        })
                        .join("");

                    return `
                        <div class="sm-q-card">
                            <div class="sm-q-head">
                                <span class="sm-q-num">Question ${idx + 1}</span>
                                <span class="sm-q-badge ${a.is_correct ? "ok" : "wrong"}">
                                    ${a.is_correct ? "✓" : "✕"} ${a.marks_awarded} / ${a.marks}
                                </span>
                            </div>
                            <div class="sm-q-text">${escapeHtml(a.question_text)}</div>
                            ${imgHtml}
                            <div class="sm-opt-grid">${optsHtml}</div>
                        </div>
                    `;
                })
                .join("");

            smFooter.classList.toggle("hidden", !hasWritten);
            backdrop.classList.remove("hidden");
            document.body.classList.add("no-scroll");
        } catch (err) {
            showStatus(err.message, true);
        }
    }

    smGradeForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!activeAttemptId) return;

        const grades = {};
        smAnswers.querySelectorAll(".sm-grade-input").forEach((inp) => {
            grades[inp.dataset.qid] = Number(inp.value) || 0;
        });

        smSaveBtn.disabled = true;
        smSaveBtn.textContent = "Saving...";
        try {
            const res = await apiFetch(`/faculty/attempts/${activeAttemptId}/grade`, {
                method: "POST",
                body: JSON.stringify({ grades }),
            });
            showStatus(`Saved marks! Updated total: ${res.attempt.score} / ${res.attempt.total_marks}.`);
            await Promise.all([openScriptModal(activeAttemptId), loadMarksheet()]);
        } catch (err) {
            showStatus(err.message, true);
        } finally {
            smSaveBtn.disabled = false;
            smSaveBtn.textContent = "Save Written Marks";
        }
    });

    loadMarksheet();
}

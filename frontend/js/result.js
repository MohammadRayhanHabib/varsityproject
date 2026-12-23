const user = requireRole("student");
const params = new URLSearchParams(window.location.search);
const attemptId = params.get("attemptId");

if (user) {
    const userNameEl = document.querySelector("#user-name");
    if (userNameEl) {
        userNameEl.textContent = user.student_id ? `${user.name} (${user.student_id})` : user.name;
    }
    document.querySelector("#logout-btn").addEventListener("click", logout);

    const errorBox = document.querySelector("#result-error");
    const codeBadge = document.querySelector("#exam-code-badge");
    const examTitle = document.querySelector("#exam-title");
    const scoreNumber = document.querySelector("#score-number");
    const scoreSubtitle = document.querySelector("#score-subtitle");
    const pendingBox = document.querySelector("#pending-publish-box");
    const reviewSection = document.querySelector("#sec-review");
    const leaderboardSection = document.querySelector("#sec-leaderboard");
    const reviewList = document.querySelector("#review-list");
    const leaderboardBody = document.querySelector("#leaderboard-body");

    let pendingPollTimer = null;

    if (!attemptId) {
        window.location.href = "./student-dashboard.html";
    } else {
        loadResult();
        document.addEventListener("visibilitychange", () => {
            if (!document.hidden) loadResult();
        });
    }

    async function loadResult() {
        try {
            const data = await apiFetch(`/student/attempts/${attemptId}/review`);
            const { attempt, review, results_published } = data;

            const titleText = attempt.course_code
                ? `${attempt.course_code}: ${attempt.session_title}`
                : attempt.session_title;

            codeBadge.textContent = `Exam Code: ${attempt.exam_code}`;
            examTitle.textContent = titleText;

            // Marks hidden until Faculty clicks "Publish Marks" (auto-checks every 5s)
            if (!results_published) {
                scoreNumber.textContent = attempt.status === "expired" ? "Time Over" : "Submitted";
                scoreSubtitle.textContent =
                    "Your exam script has been safely recorded. This page will unlock automatically once your Faculty publishes the marks.";
                if (pendingBox) pendingBox.classList.remove("hidden");
                if (reviewSection) reviewSection.classList.add("hidden");
                if (leaderboardSection) leaderboardSection.classList.add("hidden");
                if (!pendingPollTimer) {
                    pendingPollTimer = setInterval(() => {
                        if (!document.hidden) loadResult();
                    }, 5000);
                }
                return;
            }

            if (pendingPollTimer) {
                clearInterval(pendingPollTimer);
                pendingPollTimer = null;
            }

            if (pendingBox) pendingBox.classList.add("hidden");
            if (reviewSection) reviewSection.classList.remove("hidden");
            if (leaderboardSection) leaderboardSection.classList.remove("hidden");

            const pct = attempt.total_marks > 0 ? Math.round((attempt.score / attempt.total_marks) * 100) : 0;
            scoreNumber.textContent = `${attempt.score} / ${attempt.total_marks}`;
            scoreSubtitle.textContent = `Percentage: ${pct}% • Result Published by Faculty`;

            // Render per-question review (supports both Written & MCQ)
            reviewList.innerHTML = review
                .map((item, idx) => {
                    const imgHtml = item.image_url
                        ? `<div class="paper-q-image-wrap"><img src="${escapeHtml(item.image_url)}" alt="Question ${idx + 1} figure" class="paper-q-image" /></div>`
                        : "";

                    if (item.question_type === "written") {
                        const ansText = (item.written_answer || "").trim();
                        return `
                            <div class="review-item written">
                                <div class="review-question-text"><strong>Q${idx + 1}.</strong> ${escapeHtml(item.question_text)} <strong>(${item.marks_awarded} / ${item.marks} marks)</strong></div>
                                ${imgHtml}
                                <div class="review-meta">
                                    <div><strong>Marks Awarded:</strong> ${item.marks_awarded} / ${item.marks}</div>
                                    <div class="review-written-box">${
                                        ansText ? escapeHtml(ansText) : "<em>No answer written</em>"
                                    }</div>
                                </div>
                            </div>
                        `;
                    }

                    const optMap = {
                        A: item.option_a,
                        B: item.option_b,
                        C: item.option_c,
                        D: item.option_d,
                    };
                    const yourAns = item.selected_option
                        ? `${item.selected_option}. ${optMap[item.selected_option]}`
                        : "Not Answered";
                    const rightAns = `${item.correct_option}. ${optMap[item.correct_option]}`;

                    return `
                        <div class="review-item ${item.is_correct ? "correct" : "wrong"}">
                            <div class="review-question-text"><strong>Q${idx + 1}.</strong> ${escapeHtml(item.question_text)} <strong>(${item.marks} marks)</strong></div>
                            ${imgHtml}
                            <div class="review-meta">
                                <div>Your Answer: <strong>${escapeHtml(yourAns)}</strong> ${item.is_correct ? "(Correct)" : "(Wrong)"}</div>
                                ${!item.is_correct ? `<div>Correct Answer: <strong>${escapeHtml(rightAns)}</strong></div>` : ""}
                            </div>
                        </div>
                    `;
                })
                .join("");

            // Load Session Leaderboard
            const lbData = await apiFetch(`/exams/${attempt.session_id}/leaderboard`);
            if (lbData.leaderboard.length === 0) {
                leaderboardBody.innerHTML = `<tr><td colspan="4" class="muted">No submissions yet.</td></tr>`;
                return;
            }

            leaderboardBody.innerHTML = lbData.leaderboard
                .map((row, idx) => {
                    const mins = Math.floor((row.duration_sec || 0) / 60);
                    const secs = (row.duration_sec || 0) % 60;
                    return `
                        <tr>
                            <td><strong>#${idx + 1}</strong></td>
                            <td>${escapeHtml(row.name)} ${row.student_id ? `(${escapeHtml(row.student_id)})` : ""}</td>
                            <td><strong>${row.score} / ${row.total_marks}</strong></td>
                            <td>${mins}m ${secs}s</td>
                        </tr>
                    `;
                })
                .join("");
        } catch (err) {
            errorBox.textContent = err.message;
            errorBox.classList.remove("hidden");
        }
    }
}

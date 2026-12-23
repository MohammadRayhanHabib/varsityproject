const user = requireRole("student");

if (user) {
    document.querySelector("#user-name").textContent = user.student_id
        ? `${user.name} (${user.student_id})`
        : user.name;

    document.querySelector("#logout-btn").addEventListener("click", logout);

    const joinForm = document.querySelector("#join-form");
    const codeInput = document.querySelector("#exam-code-input");
    const joinBtn = document.querySelector("#join-btn");
    const joinError = document.querySelector("#join-error");
    const attemptsBody = document.querySelector("#attempts-body");

    // 1. Join an Active Exam Session via 6-char Exam Code
    joinForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        joinError.classList.add("hidden");
        joinBtn.disabled = true;

        const code = codeInput.value.trim().toUpperCase();
        try {
            const examData = await apiFetch("/student/exams/join", {
                method: "POST",
                body: JSON.stringify({ exam_code: code }),
            });

            // Save active exam session payload so exam.html loads immediately
            sessionStorage.setItem("active_exam", JSON.stringify(examData));
            window.location.href = "./exam.html";
        } catch (err) {
            joinError.textContent = err.message;
            joinError.classList.remove("hidden");
        } finally {
            joinBtn.disabled = false;
        }
    });

    // 2. Load Student's Past Exam Attempts & Populate Stats
    async function loadHistory() {
        try {
            const data = await apiFetch("/student/attempts/my");
            const publishedGraded = data.attempts.filter(
                (a) => a.results_published && a.score !== null && a.total_marks > 0
            );
            const statTaken = document.querySelector("#stat-taken");
            const statAvg = document.querySelector("#stat-avg");
            const statBest = document.querySelector("#stat-best");

            if (statTaken) statTaken.textContent = data.attempts.length;
            if (publishedGraded.length > 0) {
                const pcts = publishedGraded.map((a) => Math.round((a.score / a.total_marks) * 100));
                const avg = Math.round(pcts.reduce((s, p) => s + p, 0) / pcts.length);
                const best = Math.max(...pcts);
                if (statAvg) statAvg.textContent = `${avg}%`;
                if (statBest) statBest.textContent = `${best}%`;
            } else {
                if (statAvg) statAvg.textContent = "--%";
                if (statBest) statBest.textContent = "--%";
            }

            if (data.attempts.length === 0) {
                attemptsBody.innerHTML = `<tr><td colspan="5" class="muted">No exams taken yet. Enter an exam code above to start!</td></tr>`;
                return;
            }

            attemptsBody.innerHTML = data.attempts
                .map((a) => {
                    const isCompleted = a.status === "submitted" || a.status === "expired";
                    let scoreCell = `<span class="muted">—</span>`;
                    if (isCompleted) {
                        if (a.results_published && a.score !== null) {
                            const pct = a.total_marks > 0 ? Math.round((a.score / a.total_marks) * 100) : 0;
                            scoreCell = `<strong>${a.score} / ${a.total_marks}</strong> <span class="muted">(${pct}%)</span>`;
                        } else {
                            scoreCell = `<span class="badge">Pending Release</span>`;
                        }
                    }

                    let statusBadge = `<span class="badge">In Progress</span>`;
                    if (a.status === "submitted") statusBadge = `<span class="badge active">Submitted</span>`;
                    if (a.status === "expired") statusBadge = `<span class="badge faculty">Time Over</span>`;

                    let action = `<span class="muted">In Progress</span>`;
                    if (isCompleted) {
                        action = a.results_published
                            ? `<a href="./result.html?attemptId=${a.attempt_id}" class="btn small outline">View Result</a>`
                            : `<a href="./result.html?attemptId=${a.attempt_id}" class="btn small outline">Check Status</a>`;
                    }

                    return `
                        <tr>
                            <td><strong>${escapeHtml(a.session_title)}</strong></td>
                            <td><span class="code-chip">${escapeHtml(a.exam_code)}</span></td>
                            <td>${scoreCell}</td>
                            <td>${statusBadge}</td>
                            <td>${action}</td>
                        </tr>
                    `;
                })
                .join("");
        } catch (err) {
            attemptsBody.innerHTML = `<tr><td colspan="5" class="alert error">${escapeHtml(err.message)}</td></tr>`;
        }
    }

    loadHistory();

    // Auto-sync student dashboard every 5s & on tab focus so marks appear immediately when Faculty clicks Publish Marks
    setInterval(() => {
        if (!document.hidden) loadHistory();
    }, 5000);
    document.addEventListener("visibilitychange", () => {
        if (!document.hidden) loadHistory();
    });
}

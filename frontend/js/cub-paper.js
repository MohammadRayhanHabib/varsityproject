// Shared helper for rendering the Canadian University of Bangladesh (CUB) Official Question Paper Header

function formatDurationLabel(seconds) {
    const totalMins = Math.max(1, Math.round((Number(seconds) || 0) / 60));
    const hours = Math.floor(totalMins / 60);
    const mins = totalMins % 60;

    if (hours > 0 && mins === 0) {
        return `${hours} ${hours === 1 ? "Hour" : "Hours"}`;
    }
    if (hours > 0 && mins > 0) {
        return `${hours} ${hours === 1 ? "Hour" : "Hours"} ${mins} Min`;
    }
    return `${totalMins} ${totalMins === 1 ? "Minute" : "Minutes"}`;
}

function getTodayFormatted() {
    const d = new Date();
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
}

function buildCubHeaderHtml(paper) {
    const school = escapeHtml(paper.school_name || "SCHOOL OF SCIENCE AND ENGINEERING");
    const dept = escapeHtml(paper.department_name || "Department of Computer Science and Engineering");
    const term = escapeHtml(paper.exam_term || "Final Examination, Summer 2026");
    const courseCode = escapeHtml(paper.course_code || "CSE-1303.1");
    const courseTitle = escapeHtml(paper.session_title || paper.title || "Course Examination");
    const teacher = escapeHtml(paper.course_teacher || "Course Instructor");
    const examDate = escapeHtml(paper.exam_date || getTodayFormatted());
    const durationText = formatDurationLabel(paper.time_limit_sec || paper.default_time_sec || 3600);
    const totalMarks = Number(paper.total_marks) || 0;
    const instructions = escapeHtml(
        paper.instructions ||
            "(Answer all questions. Figures in the right margin indicate full marks. Parts of the same questions are to be answered sequentially.)"
    );

    return `
        <header class="paper-header">
            <div class="paper-brand">
                <svg class="maple-icon" viewBox="0 0 64 64" aria-hidden="true">
                    <path fill="currentColor" d="M32 3l5.2 13.8 8.3-4.2-2.6 12.2 11.1-2.5-5.6 9.5 6.6 4.7-12.4 3.5 1.8 7.5-10.4-2.8V61h-4V44.7l-10.4 2.8 1.8-7.5-12.4-3.5 6.6-4.7-5.6-9.5 11.1 2.5-2.6-12.2 8.3 4.2z"/>
                </svg>
                <div class="brand-text">
                    <div class="brand-line">CANADIAN</div>
                    <div class="brand-line">UNIVERSITY</div>
                    <div class="brand-line sub">OF BANGLADESH</div>
                    <div class="brand-motto">Inspiring Applied Knowledge</div>
                </div>
            </div>

            <div class="paper-heading">
                <div class="paper-school">${school}</div>
                <div class="paper-dept">${dept}</div>
                <div class="paper-line">${term}</div>
                <div class="paper-line">${courseCode}: ${courseTitle}</div>
                <div class="paper-line">Course Teacher: ${teacher}</div>
                <div class="paper-line">Date: ${examDate}</div>
            </div>
        </header>

        <div class="paper-meta-bar">
            <span>Duration: ${durationText}</span>
            ${paper.total_sets > 1 && paper.assigned_set ? `<span>Question Set: <strong>Set ${escapeHtml(paper.assigned_set)}</strong></span>` : ""}
            <span>Full marks: ${totalMarks}</span>
        </div>

        <p class="paper-instructions">${instructions}</p>
    `;
}

// Reusable Launch Exam Modal so Faculty can name each live exam (e.g. "1st Semester CSE First Quiz - Spring 2025 Batch")
function openLaunchExamModal({ defaultName, defaultMinutes, onConfirm }) {
    const existing = document.querySelector("#launch-exam-modal");
    if (existing) existing.remove();

    const backdrop = document.createElement("div");
    backdrop.id = "launch-exam-modal";
    backdrop.className = "modal-backdrop no-print";
    backdrop.innerHTML = `
        <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="launch-modal-title">
            <h3 id="launch-modal-title">Name &amp; Start Live Exam</h3>
            <p class="muted" style="margin-bottom: 14px">
                Give this exam session a clear name for your batch/semester before generating the code.
            </p>
            <form id="launch-modal-form">
                <div class="field">
                    <label for="launch-session-name">Exam Name *</label>
                    <input
                        type="text"
                        id="launch-session-name"
                        class="input"
                        value="${escapeHtml(defaultName || "")}"
                        placeholder="e.g. 1st Semester CSE First Quiz - Spring 2025 Batch"
                        required
                    />
                </div>
                <div class="field" style="margin-top: 12px">
                    <label for="launch-session-mins">Time Limit (minutes) *</label>
                    <input
                        type="number"
                        id="launch-session-mins"
                        class="input"
                        value="${Math.max(1, Number(defaultMinutes) || 15)}"
                        min="1"
                        max="300"
                        required
                    />
                </div>
                <div class="modal-actions">
                    <button type="button" id="launch-cancel-btn" class="btn outline small">Cancel</button>
                    <button type="submit" id="launch-confirm-btn" class="btn purple small">Start &amp; Get Code</button>
                </div>
            </form>
        </div>
    `;

    document.body.appendChild(backdrop);

    const nameInput = backdrop.querySelector("#launch-session-name");
    const minsInput = backdrop.querySelector("#launch-session-mins");
    const cancelBtn = backdrop.querySelector("#launch-cancel-btn");
    const form = backdrop.querySelector("#launch-modal-form");

    nameInput.focus();
    nameInput.select();

    function close() {
        backdrop.remove();
    }

    cancelBtn.addEventListener("click", close);
    backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) close();
    });

    form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const sessionTitle = nameInput.value.trim();
        const timeLimitSec = Math.max(1, Number(minsInput.value) || 15) * 60;
        if (!sessionTitle) {
            nameInput.focus();
            return;
        }
        close();
        await onConfirm({ session_title: sessionTitle, time_limit_sec: timeLimitSec });
    });
}

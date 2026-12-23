-- 1. Users (Faculty and Students)
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    email VARCHAR(160) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('faculty', 'student')),
    student_id VARCHAR(50),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Quizzes (Draft Question Themes & Custom Papers with CUB Header Metadata)
CREATE TABLE IF NOT EXISTS quizzes (
    id SERIAL PRIMARY KEY,
    title VARCHAR(200) NOT NULL,
    description TEXT DEFAULT '',
    theme_category VARCHAR(80) DEFAULT 'General',
    is_draft_theme BOOLEAN DEFAULT FALSE,
    default_time_sec INT NOT NULL DEFAULT 300,
    school_name VARCHAR(200) DEFAULT 'SCHOOL OF SCIENCE AND ENGINEERING',
    department_name VARCHAR(200) DEFAULT 'Department of Computer Science and Engineering',
    exam_term VARCHAR(150) DEFAULT 'Final Examination, Summer 2026',
    course_code VARCHAR(80) DEFAULT 'CSE-1303.1',
    course_teacher VARCHAR(150) DEFAULT 'Dr. Demo Faculty',
    instructions TEXT DEFAULT 'Answer all questions. Figures in the right margin indicate full marks. Parts of the same question are to be answered sequentially.',
    created_by INT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Questions (supports both MCQ and Written/Descriptive questions)
CREATE TABLE IF NOT EXISTS questions (
    id SERIAL PRIMARY KEY,
    quiz_id INT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
    question_type VARCHAR(20) NOT NULL DEFAULT 'mcq' CHECK (question_type IN ('mcq', 'written')),
    question_text TEXT NOT NULL,
    image_url TEXT,
    option_a TEXT,
    option_b TEXT,
    option_c TEXT,
    option_d TEXT,
    correct_option CHAR(1) CHECK (correct_option IN ('A', 'B', 'C', 'D')),
    marks INT NOT NULL DEFAULT 1,
    question_set VARCHAR(10) NOT NULL DEFAULT 'A'
);

-- 4. Live Exam Sessions started by Faculty (stores snapshot of CUB paper header + 6-char code)
CREATE TABLE IF NOT EXISTS exam_sessions (
    id SERIAL PRIMARY KEY,
    quiz_id INT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
    exam_code VARCHAR(12) UNIQUE NOT NULL,
    session_title VARCHAR(200) NOT NULL,
    time_limit_sec INT NOT NULL DEFAULT 300,
    school_name VARCHAR(200) DEFAULT 'SCHOOL OF SCIENCE AND ENGINEERING',
    department_name VARCHAR(200) DEFAULT 'Department of Computer Science and Engineering',
    exam_term VARCHAR(150) DEFAULT 'Final Examination, Summer 2026',
    course_code VARCHAR(80) DEFAULT 'CSE-1303.1',
    course_teacher VARCHAR(150) DEFAULT 'Dr. Demo Faculty',
    exam_date VARCHAR(40) DEFAULT '',
    instructions TEXT DEFAULT '',
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended')),
    results_published BOOLEAN NOT NULL DEFAULT FALSE,
    started_by INT REFERENCES users(id) ON DELETE SET NULL,
    started_at TIMESTAMPTZ DEFAULT NOW(),
    ended_at TIMESTAMPTZ
);

-- 5. Student Attempts per Exam Session
CREATE TABLE IF NOT EXISTS attempts (
    id SERIAL PRIMARY KEY,
    session_id INT NOT NULL REFERENCES exam_sessions(id) ON DELETE CASCADE,
    user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'expired')),
    assigned_set VARCHAR(10) NOT NULL DEFAULT 'A',
    score INT NOT NULL DEFAULT 0,
    total_marks INT NOT NULL DEFAULT 0,
    started_at TIMESTAMPTZ DEFAULT NOW(),
    submitted_at TIMESTAMPTZ,
    UNIQUE (session_id, user_id)
);

-- 6. Per-Question Answers (supports MCQ choice + Written text response)
CREATE TABLE IF NOT EXISTS attempt_answers (
    id SERIAL PRIMARY KEY,
    attempt_id INT NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
    question_id INT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    selected_option CHAR(1) CHECK (selected_option IN ('A', 'B', 'C', 'D')),
    written_answer TEXT,
    is_correct BOOLEAN NOT NULL DEFAULT FALSE,
    marks_awarded INT NOT NULL DEFAULT 0,
    UNIQUE (attempt_id, question_id)
);

-- Safe Migrations for existing databases
ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS school_name VARCHAR(200) DEFAULT 'SCHOOL OF SCIENCE AND ENGINEERING';
ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS department_name VARCHAR(200) DEFAULT 'Department of Computer Science and Engineering';
ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS exam_term VARCHAR(150) DEFAULT 'Final Examination, Summer 2026';
ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS course_code VARCHAR(80) DEFAULT 'CSE-1303.1';
ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS course_teacher VARCHAR(150) DEFAULT 'Dr. Demo Faculty';
ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS instructions TEXT DEFAULT 'Answer all questions. Figures in the right margin indicate full marks. Parts of the same question are to be answered sequentially.';

ALTER TABLE questions ADD COLUMN IF NOT EXISTS question_type VARCHAR(20) NOT NULL DEFAULT 'mcq';
ALTER TABLE questions ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE questions ADD COLUMN IF NOT EXISTS question_set VARCHAR(10) NOT NULL DEFAULT 'A';
ALTER TABLE questions ALTER COLUMN option_a DROP NOT NULL;
ALTER TABLE questions ALTER COLUMN option_b DROP NOT NULL;
ALTER TABLE questions ALTER COLUMN option_c DROP NOT NULL;
ALTER TABLE questions ALTER COLUMN option_d DROP NOT NULL;
ALTER TABLE questions ALTER COLUMN correct_option DROP NOT NULL;

ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS school_name VARCHAR(200) DEFAULT 'SCHOOL OF SCIENCE AND ENGINEERING';
ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS department_name VARCHAR(200) DEFAULT 'Department of Computer Science and Engineering';
ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS exam_term VARCHAR(150) DEFAULT 'Final Examination, Summer 2026';
ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS course_code VARCHAR(80) DEFAULT 'CSE-1303.1';
ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS course_teacher VARCHAR(150) DEFAULT 'Dr. Demo Faculty';
ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS exam_date VARCHAR(40) DEFAULT '';
ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS instructions TEXT DEFAULT '';
ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS results_published BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE attempt_answers ADD COLUMN IF NOT EXISTS written_answer TEXT;
ALTER TABLE attempt_answers ADD COLUMN IF NOT EXISTS marks_awarded INT NOT NULL DEFAULT 0;
ALTER TABLE attempts ADD COLUMN IF NOT EXISTS assigned_set VARCHAR(10) NOT NULL DEFAULT 'A';

-- 7. Password Reset OTP Codes (10-minute expiry, single-use)
CREATE TABLE IF NOT EXISTS password_resets (
    id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reset_code VARCHAR(10) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Helpful Indexes
CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id);
CREATE INDEX IF NOT EXISTS idx_questions_quiz_id ON questions(quiz_id);
CREATE INDEX IF NOT EXISTS idx_exam_sessions_code ON exam_sessions(exam_code);
CREATE INDEX IF NOT EXISTS idx_attempts_session_score ON attempts(session_id, score DESC);
CREATE INDEX IF NOT EXISTS idx_attempts_user_id ON attempts(user_id);

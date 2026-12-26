require('dotenv').config();
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const { generateStrongPassword } = require('./utils/security');

const User = require('./models/User');
const Branch = require('./models/Branch');
const Teacher = require('./models/Teacher');
const Student = require('./models/Student');
const Fee = require('./models/Fee');
const Attendance = require('./models/Attendance');
const Timetable = require('./models/Timetable');
const Notice = require('./models/Notice');
const Certificate = require('./models/Certificate');

const BCRYPT_COST = 12;
const ACADEMIC_YEAR = '2025-2026';

const BRANCH_SEEDS = [
    {
        name: 'Computer Science and Engineering',
        code: 'CSE',
        description: 'Department of Computer Science and Engineering — Computing, AI, Data Systems, and Software Engineering.',
        duration: '4 Years',
        totalSeats: 120,
        feeStructure: { totalFee: 85000, tuitionFee: 65000, examFee: 6000, labFee: 10000, otherFee: 4000 },
        subjects: ['Data Structures', 'Database Management Systems', 'Operating Systems', 'Computer Networks', 'Software Engineering']
    },
    {
        name: 'Electronics and Communication Engineering',
        code: 'ECE',
        description: 'Department of Electronics and Communication — Embedded Systems, VLSI, Signal Processing, and Telecommunications.',
        duration: '4 Years',
        totalSeats: 90,
        feeStructure: { totalFee: 80000, tuitionFee: 60000, examFee: 6000, labFee: 10000, otherFee: 4000 },
        subjects: ['Digital Electronics', 'Signals and Systems', 'Microprocessors', 'VLSI Design', 'Communication Systems']
    },
    {
        name: 'Mechanical Engineering',
        code: 'MECH',
        description: 'Department of Mechanical Engineering — Thermodynamics, Robotics, CAD/CAM, and Manufacturing Systems.',
        duration: '4 Years',
        totalSeats: 90,
        feeStructure: { totalFee: 78000, tuitionFee: 58000, examFee: 6000, labFee: 10000, otherFee: 4000 },
        subjects: ['Engineering Mechanics', 'Thermodynamics', 'Fluid Mechanics', 'Machine Design', 'Manufacturing Technology']
    },
    {
        name: 'Civil Engineering',
        code: 'CIVIL',
        description: 'Department of Civil Engineering — Structural Analysis, Geotechnical Systems, and Sustainable Infrastructure.',
        duration: '4 Years',
        totalSeats: 60,
        feeStructure: { totalFee: 75000, tuitionFee: 56000, examFee: 6000, labFee: 9000, otherFee: 4000 },
        subjects: ['Structural Analysis', 'Surveying', 'Geotechnical Engineering', 'Concrete Technology', 'Transportation Engineering']
    },
    {
        name: 'Master of Computer Applications',
        code: 'MCA',
        description: 'Postgraduate Department of Computer Applications — Cloud Computing, Enterprise Web, and Cybersecurity.',
        duration: '2 Years',
        totalSeats: 60,
        feeStructure: { totalFee: 72000, tuitionFee: 54000, examFee: 6000, labFee: 8000, otherFee: 4000 },
        subjects: ['Advanced Java', 'Cloud Architecture', 'Information Security', 'Machine Learning', 'Full Stack Development']
    }
];

const TEACHER_TEMPLATES = [
    // CSE (2)
    { branchCode: 'CSE', employeeId: 'EMP-CSE-01', name: 'Dr. Arvind Kulkarni', email: 'arvind.kulkarni@erp-seed.local', phone: '9820100101', qualification: 'Ph.D. Computer Science', experience: '12 Years', salary: 92000, gender: 'Male', subjectIndices: [0, 1, 4], className: 'B.Tech', shift: 'Morning Shift' },
    { branchCode: 'CSE', employeeId: 'EMP-CSE-02', name: 'Prof. Meera Nair', email: 'meera.nair@erp-seed.local', phone: '9820100102', qualification: 'M.Tech AI & Data Science', experience: '8 Years', salary: 76000, gender: 'Female', subjectIndices: [2, 3], className: 'B.Tech', shift: 'Morning Shift' },
    // ECE (2)
    { branchCode: 'ECE', employeeId: 'EMP-ECE-01', name: 'Dr. Rajeshwar Menon', email: 'rajeshwar.menon@erp-seed.local', phone: '9820100201', qualification: 'Ph.D. VLSI Systems', experience: '14 Years', salary: 94000, gender: 'Male', subjectIndices: [0, 1, 3], className: 'B.Tech', shift: 'Morning Shift' },
    { branchCode: 'ECE', employeeId: 'EMP-ECE-02', name: 'Prof. Sunita Deshmukh', email: 'sunita.deshmukh@erp-seed.local', phone: '9820100202', qualification: 'M.Tech Embedded Systems', experience: '7 Years', salary: 72000, gender: 'Female', subjectIndices: [2, 4], className: 'B.Tech', shift: 'Morning Shift' },
    // MECH (2)
    { branchCode: 'MECH', employeeId: 'EMP-MECH-01', name: 'Dr. Harishankar Tiwari', email: 'harishankar.tiwari@erp-seed.local', phone: '9820100301', qualification: 'Ph.D. Thermal Engineering', experience: '15 Years', salary: 91000, gender: 'Male', subjectIndices: [0, 1, 2], className: 'B.Tech', shift: 'Morning Shift' },
    { branchCode: 'MECH', employeeId: 'EMP-MECH-02', name: 'Prof. Kavita Joshi', email: 'kavita.joshi@erp-seed.local', phone: '9820100302', qualification: 'M.Tech CAD/CAM', experience: '6 Years', salary: 68000, gender: 'Female', subjectIndices: [3, 4], className: 'B.Tech', shift: 'Morning Shift' },
    // CIVIL (2)
    { branchCode: 'CIVIL', employeeId: 'EMP-CIV-01', name: 'Dr. Vikramaditya Rao', email: 'vikramaditya.rao@erp-seed.local', phone: '9820100401', qualification: 'Ph.D. Structural Engg', experience: '11 Years', salary: 86000, gender: 'Male', subjectIndices: [0, 1, 3], className: 'B.Tech', shift: 'Morning Shift' },
    { branchCode: 'CIVIL', employeeId: 'EMP-CIV-02', name: 'Prof. Anjali Chatterjee', email: 'anjali.chatterjee@erp-seed.local', phone: '9820100402', qualification: 'M.Tech Geotech', experience: '5 Years', salary: 65000, gender: 'Female', subjectIndices: [2, 4], className: 'B.Tech', shift: 'Morning Shift' },
    // MCA (2)
    { branchCode: 'MCA', employeeId: 'EMP-MCA-01', name: 'Dr. Siddharth Bansal', email: 'siddharth.bansal@erp-seed.local', phone: '9820100501', qualification: 'Ph.D. Information Security', experience: '10 Years', salary: 88000, gender: 'Male', subjectIndices: [0, 1, 2], className: 'MCA', shift: 'Morning Shift' },
    { branchCode: 'MCA', employeeId: 'EMP-MCA-02', name: 'Prof. Neha Kapoor', email: 'neha.kapoor@erp-seed.local', phone: '9820100502', qualification: 'MCA, M.Tech Cloud', experience: '6 Years', salary: 70000, gender: 'Female', subjectIndices: [3, 4], className: 'MCA', shift: 'Morning Shift' }
];

const STUDENT_NAMES = [
    ['Aarav Sharma', 'Male'], ['Diya Patel', 'Female'], ['Rohan Verma', 'Male'], ['Ananya Iyer', 'Female'], ['Kabir Singh', 'Male'], ['Ishita Reddy', 'Female'],
    ['Aditya Nair', 'Male'], ['Sneha Kulkarni', 'Female'], ['Vivaan Gupta', 'Male'], ['Tanvi Deshmukh', 'Female'], ['Karan Malhotra', 'Male'], ['Riya Chatterjee', 'Female'],
    ['Arjun Mehta', 'Male'], ['Pooja Joshi', 'Female'], ['Nikhil Tiwari', 'Male'], ['Shreya Banerjee', 'Female'], ['Pranav Rao', 'Male'], ['Aditi Saxena', 'Female'],
    ['Siddharth Jain', 'Male'], ['Nandini Pillai', 'Female'], ['Manish Yadav', 'Male'], ['Kritika Bose', 'Female'], ['Varun Chauhan', 'Male'], ['Megha Kapoor', 'Female'],
    ['Devansh Mishra', 'Male'], ['Sakshi Agarwal', 'Female'], ['Harshvardhan Roy', 'Male'], ['Bhavna Thakur', 'Female'], ['Yashwant Pawar', 'Male'], ['Pallavi Nambiar', 'Female']
];

const NOTICE_SEEDS = [
    { title: 'Academic Calendar & Odd/Even Semester Schedule 2025-26', content: 'The updated academic calendar detailing lecture commencement, internal assessment windows, and practical exam schedules has been finalized for all departments.', category: 'Academic', targetAudience: 'All', branchCode: null, isPinned: true, daysValid: 60 },
    { title: 'End-Semester Theory Examination Timetable Released', content: 'Final semester theory examinations will commence next month. Students must ensure 75% minimum attendance and clear library/laboratory dues before hall ticket generation.', category: 'Exam', targetAudience: 'Students', branchCode: null, isPinned: true, daysValid: 45 },
    { title: 'Campus Independence / Foundation Day Holiday Notice', content: 'All academic classes and administrative offices will remain closed on the upcoming Foundation Day public holiday. Regular timetable resumes the following working day.', category: 'Holiday', targetAudience: 'All', branchCode: null, isPinned: false, daysValid: 30 },
    { title: 'Semester Tuition & Lab Fee Installment Reminder', content: 'Students with pending fee balances are requested to complete their semester installment via Online Transfer, Cheque, or Accounts Counter before the due date to avoid late fines.', category: 'Urgent', targetAudience: 'Students', branchCode: null, isPinned: true, daysValid: 30 },
    { title: 'Annual Inter-College TechFest & Hackathon Registration', content: 'Registrations are open for the Annual Campus TechFest, Coding Marathon, and Robotics Expo. Teams of up to 4 students can submit project abstracts through department coordinators.', category: 'Event', targetAudience: 'All', branchCode: null, isPinned: false, daysValid: 40 },
    { title: 'Faculty Board Meeting on Outcome-Based Education (OBE)', content: 'All department faculty members are invited to attend the monthly Academic Quality & OBE review meeting in the Main Conference Hall at 3:30 PM.', category: 'Academic', targetAudience: 'Teachers', branchCode: null, isPinned: false, daysValid: 20 },
    { title: 'CSE Practical & Project Viva Schedule', content: 'Computer Science final-year project reviews and Data Structures / DBMS lab viva examinations will be conducted in Computer Lab Block B as per the branch timetable.', category: 'Exam', targetAudience: 'Students', branchCode: 'CSE', isPinned: false, daysValid: 35 },
    { title: 'ECE VLSI & Embedded Systems Workshop', content: 'A two-day hands-on workshop on FPGA prototyping and Embedded C debugging is scheduled for Electronics students in VLSI Lab 204.', category: 'Event', targetAudience: 'Students', branchCode: 'ECE', isPinned: false, daysValid: 30 },
    { title: 'Mechanical Workshop Safety & Lab Attire Guidelines', content: 'Students attending Fluid Mechanics and Manufacturing Technology labs must wear mandatory safety shoes and lab coats prior to machine operation.', category: 'Academic', targetAudience: 'Students', branchCode: 'MECH', isPinned: false, daysValid: 60 },
    { title: 'Civil Surveying Field Camp Briefing', content: 'Civil Engineering students scheduled for the Total Station surveying field camp must assemble at the Civil Block courtyard at 8:30 AM.', category: 'Academic', targetAudience: 'Students', branchCode: 'CIVIL', isPinned: false, daysValid: 30 },
    { title: 'MCA Cloud Computing & Security Certification Drive', content: 'Final semester MCA students can register for the subsidized Cloud Architecture and Cybersecurity industry readiness boot camp.', category: 'Announcement', targetAudience: 'Students', branchCode: 'MCA', isPinned: false, daysValid: 45 },
    { title: 'Mid-Term Answer Script Evaluation & Marks Upload Deadline', content: 'All teaching faculty are requested to complete mid-term paper evaluation and upload marks on the ERP portal by Friday 5:00 PM.', category: 'Urgent', targetAudience: 'Teachers', branchCode: null, isPinned: false, daysValid: 25 },
    { title: 'Central Library Extended Hours During Exam Preparation', content: 'The Central Library reading hall will remain open until 10:00 PM on weekdays and 6:00 PM on Saturdays throughout the examination period.', category: 'Announcement', targetAudience: 'All', branchCode: null, isPinned: false, daysValid: 50 },
    { title: 'Annual Sports Meet & Athletics Selection Trials', content: 'Athletics, Cricket, Badminton, and Chess trials for the Annual Inter-Department Sports Meet begin next week at the Campus Sports Complex.', category: 'Event', targetAudience: 'Students', branchCode: null, isPinned: false, daysValid: 35 },
    { title: 'Campus Wi-Fi Maintenance Window Notification', content: 'Scheduled IT network maintenance will occur this Sunday between 6:00 AM and 8:00 AM. Portal services may experience brief interruptions.', category: 'Other', targetAudience: 'All', branchCode: null, isPinned: false, daysValid: 15 },
    { title: 'Research Grant & FDP Proposal Submission Call', content: 'Faculty members interested in submitting Faculty Development Program (FDP) or sponsored research grant proposals should submit drafts to the R&D Cell.', category: 'Announcement', targetAudience: 'Teachers', branchCode: null, isPinned: false, daysValid: 45 }
];

const CERT_SPECS = [
    { type: 'Merit', title: 'Academic Excellence Merit Certificate', status: 'Issued' },
    { type: 'Course Completion', title: 'Full Stack Web Development Completion', status: 'Issued' },
    { type: 'Achievement', title: 'Smart Campus Hackathon Winner', status: 'Issued' },
    { type: 'Bonafide', title: 'Official Bonafide Student Certificate', status: 'Issued' },
    { type: 'Course Completion', title: 'VLSI & Embedded Design Program', status: 'Issued' },
    { type: 'Merit', title: 'Semester Topper Honor Roll', status: 'Issued' },
    { type: 'Achievement', title: 'Robotics & Automation Championship', status: 'Issued' },
    { type: 'Bonafide', title: 'Passport & Scholarship Bonafide', status: 'Issued' },
    { type: 'Course Completion', title: 'Cloud Security & DevOps Workshop', status: 'Issued' },
    { type: 'Achievement', title: 'Best Technical Paper Presentation', status: 'Issued' },
    { type: 'Merit', title: 'Dean List Academic Distinction', status: 'Issued' },
    { type: 'Other', title: 'Industrial Training Internship Verification', status: 'Revoked' }
];

async function hashPassword(plainText) {
    const salt = await bcrypt.genSalt(BCRYPT_COST);
    return await bcrypt.hash(plainText, salt);
}

function resolveCertificateFileUrl() {
    const uploadsDir = path.join(__dirname, 'uploads');
    if (fs.existsSync(uploadsDir)) {
        const files = fs.readdirSync(uploadsDir).filter((f) => /^[0-9a-f-]{36}\.(pdf|png|jpg|webp)$/i.test(f));
        const pdf = files.find((f) => f.toLowerCase().endsWith('.pdf'));
        if (pdf) return `/api/uploads/${pdf}`;
        if (files[0]) return `/api/uploads/${files[0]}`;
    }
    return 'https://erp-cell.ionode.cloud/certificates/sample-certificate.pdf';
}

function timeRangesOverlap(aStart, aEnd, bStart, bEnd) {
    return aStart < bEnd && bStart < aEnd;
}

async function seedDatabase() {
    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_SEED_IN_PROD !== 'true') {
        console.error('Refusing to run seeder in production without ALLOW_SEED_IN_PROD=true.');
        process.exit(1);
    }

    await connectDB();
    console.log('MongoDB connection successful.');

    const counts = {
        branches: { inserted: 0, existing: 0 },
        teachers: { inserted: 0, existing: 0 },
        students: { inserted: 0, existing: 0 },
        fees: { inserted: 0, existing: 0 },
        attendance: { inserted: 0, existing: 0 },
        timetable: { inserted: 0, existing: 0 },
        notices: { inserted: 0, existing: 0 },
        certificates: { inserted: 0, existing: 0 }
    };

    try {
        // 0. Ensure an Admin user exists for createdBy / issuedBy references (never overwrite existing admin accounts)
        let adminUser = await User.findOne({ role: 'admin', isActive: true });
        if (!adminUser) {
            const adminEmail = (process.env.SEED_ADMIN_EMAIL || 'admin@erp-seed.local').trim().toLowerCase();
            const adminPlain = process.env.SEED_ADMIN_PASSWORD || generateStrongPassword('SeedAdmin');
            const hashedAdminPw = await hashPassword(adminPlain);
            adminUser = await User.create({
                name: 'Campus Administrator',
                loginId: adminEmail,
                password: hashedAdminPw,
                role: 'admin',
                isActive: true
            });
        }

        // 1. Seed Branches (5 branches)
        const branchByCode = new Map();
        const subjectsByCode = new Map();
        for (const bSpec of BRANCH_SEEDS) {
            let branch = await Branch.findOne({ code: bSpec.code });
            if (!branch) {
                branch = await Branch.create({ ...bSpec, isActive: true });
                counts.branches.inserted++;
            } else {
                counts.branches.existing++;
            }
            branchByCode.set(bSpec.code, branch);
            const effectiveSubjects = Array.isArray(branch.subjects) && branch.subjects.length > 0
                ? branch.subjects
                : bSpec.subjects;
            subjectsByCode.set(bSpec.code, effectiveSubjects);
        }

        // 2. Seed Teachers (10 teachers, 2 per branch)
        const teachersByBranch = new Map();
        for (let i = 0; i < TEACHER_TEMPLATES.length; i++) {
            const tSpec = TEACHER_TEMPLATES[i];
            const branch = branchByCode.get(tSpec.branchCode);
            const branchSubjects = subjectsByCode.get(tSpec.branchCode) || [];
            const assignedSubjects = tSpec.subjectIndices.map((idx) => branchSubjects[idx]).filter(Boolean);

            let teacher = await Teacher.findOne({ $or: [{ email: tSpec.email }, { employeeId: tSpec.employeeId }] });
            if (!teacher) {
                let tUser = await User.findOne({ loginId: tSpec.email });
                if (!tUser) {
                    const plain = process.env.SEED_DEFAULT_PASSWORD || generateStrongPassword(tSpec.name);
                    const hashedPw = await hashPassword(plain);
                    tUser = await User.create({
                        name: tSpec.name,
                        loginId: tSpec.email,
                        password: hashedPw,
                        role: 'teacher',
                        isActive: true
                    });
                }
                teacher = await Teacher.create({
                    name: tSpec.name,
                    email: tSpec.email,
                    phone: tSpec.phone,
                    employeeId: tSpec.employeeId,
                    branch: branch._id,
                    subjects: assignedSubjects,
                    className: tSpec.className,
                    qualification: tSpec.qualification,
                    experience: tSpec.experience,
                    salary: tSpec.salary,
                    joiningDate: new Date(2019 + (i % 5), (i * 2) % 12, 10),
                    contractType: 'Permanent',
                    shift: tSpec.shift,
                    workLocation: `${branch.code} Academic Block`,
                    teacherDetails: `Faculty specializing in ${assignedSubjects.join(', ')}.`,
                    gender: tSpec.gender,
                    bloodGroup: ['O+', 'A+', 'B+', 'AB+'][i % 4],
                    currentAddress: `Faculty Quarters ${101 + i}, Campus`,
                    permanentAddress: `${20 + i} University Enclave`,
                    address: `Faculty Quarters ${101 + i}, Campus`,
                    userId: tUser._id,
                    isActive: true
                });
                if (!tUser.refId) {
                    tUser.refId = teacher._id;
                    await tUser.save();
                }
                counts.teachers.inserted++;
            } else {
                counts.teachers.existing++;
            }

            if (!teachersByBranch.has(tSpec.branchCode)) teachersByBranch.set(tSpec.branchCode, []);
            teachersByBranch.get(tSpec.branchCode).push(teacher);
        }

        // 3. Seed Students (30 students, 6 per branch)
        const seededStudents = [];
        const semestersCycle = [2, 4, 6, 8, 4, 6];
        const categoriesCycle = ['General', 'OBC', 'General', 'SC', 'General', 'ST'];
        const branchCodes = BRANCH_SEEDS.map((b) => b.code);

        for (let idx = 0; idx < STUDENT_NAMES.length; idx++) {
            const [fullName, gender] = STUDENT_NAMES[idx];
            const branchCode = branchCodes[Math.floor(idx / 6)];
            const branch = branchByCode.get(branchCode);
            const branchOffset = idx % 6;
            const seq = String(idx + 1).padStart(3, '0');
            const rollNo = `${branchCode}-2025-${seq}`;
            const admissionNo = `ADM-2025-${seq}`;
            const emailSlug = fullName.toLowerCase().replace(/[^a-z]+/g, '.');
            const email = `${emailSlug}.${seq}@erp-seed.local`;
            const semester = semestersCycle[branchOffset];

            let student = await Student.findOne({ $or: [{ email }, { rollNo }] });
            if (!student) {
                let sUser = await User.findOne({ loginId: email });
                if (!sUser) {
                    const plain = process.env.SEED_DEFAULT_PASSWORD || generateStrongPassword(fullName);
                    const hashedPw = await hashPassword(plain);
                    sUser = await User.create({
                        name: fullName,
                        loginId: email,
                        password: hashedPw,
                        role: 'student',
                        isActive: true
                    });
                }

                student = await Student.create({
                    name: fullName,
                    email,
                    phone: `98765${String(10000 + idx).slice(-5)}`,
                    rollNo,
                    admissionNo,
                    branch: branch._id,
                    semester,
                    academicYear: ACADEMIC_YEAR,
                    className: branchCode === 'MCA' ? 'MCA' : 'B.Tech',
                    section: branchOffset % 2 === 0 ? 'A' : 'B',
                    admissionYear: 2025 - Math.floor((semester - 1) / 2),
                    gender,
                    dob: new Date(2003 + (idx % 4), idx % 12, 5 + (idx % 20)),
                    category: categoriesCycle[branchOffset],
                    photoUrl: '',
                    fatherName: `Mr. ${fullName.split(' ')[1]} Sr.`,
                    fatherPhone: `98111${String(20000 + idx).slice(-5)}`,
                    fatherOccupation: ['Engineer', 'Teacher', 'Business', 'Doctor', 'Government Service'][idx % 5],
                    motherName: `Mrs. ${fullName.split(' ')[1]}`,
                    motherPhone: `98112${String(30000 + idx).slice(-5)}`,
                    motherOccupation: ['Homemaker', 'Educator', 'Accountant', 'Nurse'][idx % 4],
                    guardianType: 'Father',
                    guardianName: `Mr. ${fullName.split(' ')[1]} Sr.`,
                    guardianPhone: `98111${String(20000 + idx).slice(-5)}`,
                    bloodGroup: ['A+', 'B+', 'O+', 'AB+', 'O-', 'A-'][idx % 6],
                    currentAddress: `Hostel Block ${(idx % 3) + 1}, Room ${200 + idx}, Campus`,
                    permanentAddress: `${10 + idx} Civic Lines, Sector ${(idx % 9) + 1}`,
                    address: `Hostel Block ${(idx % 3) + 1}, Room ${200 + idx}, Campus`,
                    subjects: subjectsByCode.get(branchCode) || branch.subjects,
                    userId: sUser._id,
                    isActive: true
                });

                if (!sUser.refId) {
                    sUser.refId = student._id;
                    await sUser.save();
                }
                counts.students.inserted++;
            } else {
                counts.students.existing++;
            }
            seededStudents.push({ student, branch, idx });
        }

        // 4. Seed Fees (30 fee records: Paid, Partial, Pending; Fee pre-save computes paidAmount & dueAmount)
        const paymentMethods = ['Online', 'Bank Transfer', 'Cheque', 'Cash'];
        for (const { student, branch, idx } of seededStudents) {
            const existingFee = await Fee.findOne({ student: student._id });
            if (!existingFee) {
                const totalAmount = branch.feeStructure?.totalFee || 75000;
                const mode = idx % 3; // 0 = Paid, 1 = Partial, 2 = Pending
                const payments = [];

                if (mode === 0) {
                    const firstHalf = Math.round(totalAmount * 0.6);
                    const secondHalf = totalAmount - firstHalf;
                    payments.push(
                        {
                            amount: firstHalf,
                            date: new Date(2025, 6, 10 + (idx % 10)),
                            method: paymentMethods[idx % paymentMethods.length],
                            transactionId: `TXN-${branch.code}-${202500 + idx}-1`,
                            remarks: 'Semester Tuition Installment 1'
                        },
                        {
                            amount: secondHalf,
                            date: new Date(2025, 9, 5 + (idx % 10)),
                            method: paymentMethods[(idx + 1) % paymentMethods.length],
                            transactionId: `TXN-${branch.code}-${202500 + idx}-2`,
                            remarks: 'Final Semester Fee Clearance'
                        }
                    );
                } else if (mode === 1) {
                    const partialAmt = Math.round(totalAmount * 0.5);
                    payments.push({
                        amount: partialAmt,
                        date: new Date(2025, 7, 12 + (idx % 12)),
                        method: paymentMethods[idx % paymentMethods.length],
                        transactionId: `TXN-${branch.code}-${202500 + idx}-P1`,
                        remarks: 'Partial Semester Fee Payment'
                    });
                }

                await Fee.create({
                    student: student._id,
                    branch: branch._id,
                    totalAmount,
                    payments,
                    academicYear: ACADEMIC_YEAR
                });
                counts.fees.inserted++;
            } else {
                counts.fees.existing++;
            }
        }

        // 5. Seed Attendance (6 recent class dates x 2 subjects per student = ~360 records)
        const baseToday = new Date();
        baseToday.setUTCHours(0, 0, 0, 0);
        const attendanceStatuses = ['Present', 'Present', 'Present', 'Present', 'Absent', 'Late'];

        for (const { student, branch, idx } of seededStudents) {
            const branchTeachers = teachersByBranch.get(branch.code) || [];
            const primaryTeacher = branchTeachers[0];
            const effectiveSubjects = subjectsByCode.get(branch.code) || branch.subjects || [];
            const subjectsToMark = effectiveSubjects.slice(0, 2);

            for (let dayOffset = 1; dayOffset <= 6; dayOffset++) {
                const attDate = new Date(baseToday);
                attDate.setUTCDate(attDate.getUTCDate() - dayOffset);

                for (let sIdx = 0; sIdx < subjectsToMark.length; sIdx++) {
                    const subject = subjectsToMark[sIdx];
                    const exists = await Attendance.findOne({
                        student: student._id,
                        subject,
                        date: attDate
                    });
                    if (!exists) {
                        const status = attendanceStatuses[(idx + dayOffset + sIdx) % attendanceStatuses.length];
                        await Attendance.create({
                            student: student._id,
                            branch: branch._id,
                            subject,
                            date: attDate,
                            startTime: sIdx === 0 ? '09:00' : '10:15',
                            endTime: sIdx === 0 ? '10:00' : '11:15',
                            status,
                            markedBy: branchTeachers[sIdx % branchTeachers.length]?._id || primaryTeacher?._id
                        });
                        counts.attendance.inserted++;
                    } else {
                        counts.attendance.existing++;
                    }
                }
            }
        }

        // 6. Seed Weekly Timetable (Monday-Saturday across all 5 branches, zero teacher or room overlap)
        const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
        const SLOT_WINDOWS = [
            { startTime: '09:00', endTime: '10:00', kind: 'academic' },
            { startTime: '10:15', endTime: '11:15', kind: 'academic' },
            { startTime: '11:30', endTime: '12:30', kind: 'academic' },
            { startTime: '12:30', endTime: '13:00', kind: 'break', label: 'Lunch Break' },
            { startTime: '13:00', endTime: '14:00', kind: 'activity', label: 'Library & Coding Lab' }
        ];

        for (let bIdx = 0; bIdx < BRANCH_SEEDS.length; bIdx++) {
            const bSpec = BRANCH_SEEDS[bIdx];
            const branch = branchByCode.get(bSpec.code);
            const branchSubjects = subjectsByCode.get(bSpec.code) || bSpec.subjects;
            const branchTeachers = teachersByBranch.get(bSpec.code) || [];

            for (let dIdx = 0; dIdx < DAYS.length; dIdx++) {
                const dayOfWeek = DAYS[dIdx];
                for (let slotIdx = 0; slotIdx < SLOT_WINDOWS.length; slotIdx++) {
                    const slot = SLOT_WINDOWS[slotIdx];
                    const { startTime, endTime, kind } = slot;
                    const isBreakOrActivity = kind === 'break' || kind === 'activity';
                    const subject = isBreakOrActivity
                        ? slot.label
                        : branchSubjects[(dIdx + slotIdx) % branchSubjects.length];
                    const teacher = isBreakOrActivity ? null : branchTeachers[slotIdx % branchTeachers.length];
                    const roomNumber = isBreakOrActivity ? '' : `R-${bIdx + 1}0${slotIdx + 1}`;
                    const semester = isBreakOrActivity ? null : [2, 4, 6][slotIdx % 3];

                    // Idempotent match for seeded slot
                    const alreadySeeded = await Timetable.findOne({
                        branch: branch._id,
                        dayOfWeek,
                        startTime,
                        endTime,
                        roomNumber,
                        isActive: true
                    });
                    if (alreadySeeded) {
                        counts.timetable.existing++;
                        continue;
                    }

                    // Conflict safety check against any pre-existing live timetable records
                    if (!isBreakOrActivity) {
                        const existingTeacherSlots = teacher
                            ? await Timetable.find({ teacher: teacher._id, dayOfWeek, isActive: true }).select('startTime endTime')
                            : [];
                        const existingRoomSlots = await Timetable.find({ roomNumber, dayOfWeek, isActive: true }).select('startTime endTime');

                        const hasConflict =
                            existingTeacherSlots.some((s) => timeRangesOverlap(startTime, endTime, s.startTime, s.endTime)) ||
                            existingRoomSlots.some((s) => timeRangesOverlap(startTime, endTime, s.startTime, s.endTime));

                        if (hasConflict) {
                            counts.timetable.existing++;
                            continue;
                        }
                    }

                    const entryType = isBreakOrActivity
                        ? kind
                        : (slotIdx === 2 && dIdx % 2 === 1 ? 'lab' : 'class');

                    await Timetable.create({
                        branch: branch._id,
                        semester,
                        className: 'ALL',
                        section: 'ALL',
                        academicYear: ACADEMIC_YEAR,
                        entryType,
                        subject,
                        teacher: teacher?._id || null,
                        dayOfWeek,
                        startTime,
                        endTime,
                        roomNumber,
                        isActive: true,
                        createdBy: adminUser._id
                    });
                    counts.timetable.inserted++;
                }
            }
        }

        // 7. Seed Notices (16 notices covering Academic, Exam, Holiday, Urgent/Fee, Event, General)
        for (const nSpec of NOTICE_SEEDS) {
            const exists = await Notice.findOne({ title: nSpec.title, isActive: true });
            if (!exists) {
                const branch = nSpec.branchCode ? branchByCode.get(nSpec.branchCode) : null;
                const expiresAt = nSpec.daysValid
                    ? new Date(Date.now() + nSpec.daysValid * 24 * 60 * 60 * 1000)
                    : null;

                await Notice.create({
                    title: nSpec.title,
                    content: nSpec.content,
                    category: nSpec.category,
                    targetAudience: nSpec.targetAudience,
                    branch: branch?._id || null,
                    isPinned: nSpec.isPinned,
                    expiresAt,
                    attachmentUrl: '',
                    readBy: [],
                    createdBy: adminUser._id,
                    isActive: true
                });
                counts.notices.inserted++;
            } else {
                counts.notices.existing++;
            }
        }

        // 8. Seed Certificates (12 certificates linked to seeded students & admin)
        const certFileUrl = resolveCertificateFileUrl();
        for (let cIdx = 0; cIdx < CERT_SPECS.length; cIdx++) {
            const spec = CERT_SPECS[cIdx];
            const certNo = `CERT-SEED-2026-${String(cIdx + 1).padStart(4, '0')}`;
            const exists = await Certificate.findOne({ certificateNumber: certNo });
            if (!exists) {
                const targetEntry = seededStudents[(cIdx * 2) % seededStudents.length];
                await Certificate.create({
                    student: targetEntry.student._id,
                    certificateTitle: spec.title,
                    certificateType: spec.type,
                    certificateNumber: certNo,
                    issueDate: new Date(2026, cIdx % 12, 5 + cIdx),
                    issuedBy: adminUser._id,
                    fileUrl: certFileUrl,
                    remarks: `${targetEntry.branch.name} — Verified Academic Record`,
                    status: spec.status
                });
                counts.certificates.inserted++;
            } else {
                counts.certificates.existing++;
            }
        }

        const totalInserted = Object.values(counts).reduce((s, c) => s + c.inserted, 0);
        const totalExisting = Object.values(counts).reduce((s, c) => s + c.existing, 0);
        const totalProcessed = totalInserted + totalExisting;

        console.log('--- Seed Execution Summary ---');
        console.log(`Branches inserted: ${counts.branches.inserted} | already existing: ${counts.branches.existing}`);
        console.log(`Teachers inserted: ${counts.teachers.inserted} | already existing: ${counts.teachers.existing}`);
        console.log(`Students inserted: ${counts.students.inserted} | already existing: ${counts.students.existing}`);
        console.log(`Fee records inserted: ${counts.fees.inserted} | already existing: ${counts.fees.existing}`);
        console.log(`Attendance records inserted: ${counts.attendance.inserted} | already existing: ${counts.attendance.existing}`);
        console.log(`Timetable records inserted: ${counts.timetable.inserted} | already existing: ${counts.timetable.existing}`);
        console.log(`Notices inserted: ${counts.notices.inserted} | already existing: ${counts.notices.existing}`);
        console.log(`Certificates inserted: ${counts.certificates.inserted} | already existing: ${counts.certificates.existing}`);
        console.log(`Total records processed: ${totalProcessed} (Inserted: ${totalInserted}, Existing: ${totalExisting})`);
    } finally {
        if (mongoose.connection.readyState !== 0) {
            await mongoose.connection.close();
            console.log('Database connection closed.');
        }
    }
}

seedDatabase().catch((err) => {
    console.error(`Seed failed: ${err.message}`);
    process.exit(1);
});

require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./models/User');
const Branch = require('./models/Branch');
const Student = require('./models/Student');
const Teacher = require('./models/Teacher');
const Fee = require('./models/Fee');
const { generateStrongPassword } = require('./utils/security');

const seed = async () => {
    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_SEED_IN_PROD !== 'true') {
        console.error('Refusing to run destructive seed in production.');
        process.exit(1);
    }

    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to DB for seeding...');

    // Clear existing data
    await User.deleteMany({});
    await Branch.deleteMany({});
    await Student.deleteMany({});
    await Teacher.deleteMany({});
    await Fee.deleteMany({});

    // ─── Admin ───
    const adminEmail = (process.env.SEED_ADMIN_EMAIL || 'admin@college-erp.local').toLowerCase();
    const adminPassword = process.env.SEED_ADMIN_PASSWORD || generateStrongPassword();
    await User.create({ name: 'Admin', loginId: adminEmail, password: adminPassword, role: 'admin' });
    console.log(`Admin created: ${adminEmail}`);

    // ─── Branches ───
    const branches = await Branch.insertMany([
        {
            name: 'Computer Science Engineering', code: 'CSE', description: 'CS & IT',
            duration: '4 Years', totalSeats: 60,
            feeStructure: { totalFee: 80000, tuitionFee: 50000, examFee: 10000, labFee: 15000, otherFee: 5000 },
            subjects: ['Data Structures', 'Algorithms', 'DBMS', 'OS', 'Computer Networks', 'Web Development', 'Machine Learning']
        },
        {
            name: 'Electronics & Communication Engineering', code: 'ECE', description: 'Electronics & Comm',
            duration: '4 Years', totalSeats: 60,
            feeStructure: { totalFee: 75000, tuitionFee: 45000, examFee: 10000, labFee: 15000, otherFee: 5000 },
            subjects: ['Circuit Theory', 'Signals & Systems', 'Digital Electronics', 'Microprocessors', 'Communication Systems']
        },
        {
            name: 'Mechanical Engineering', code: 'MECH', description: 'Mechanical',
            duration: '4 Years', totalSeats: 60,
            feeStructure: { totalFee: 70000, tuitionFee: 42000, examFee: 10000, labFee: 13000, otherFee: 5000 },
            subjects: ['Engineering Mechanics', 'Thermodynamics', 'Fluid Mechanics', 'Manufacturing', 'CAD/CAM']
        },
        {
            name: 'Civil Engineering', code: 'CIVIL', description: 'Civil & Structural',
            duration: '4 Years', totalSeats: 60,
            feeStructure: { totalFee: 68000, tuitionFee: 40000, examFee: 10000, labFee: 12000, otherFee: 6000 },
            subjects: ['Structural Analysis', 'Surveying', 'Concrete Technology', 'Geotechnical Engineering', 'Environmental Engg']
        }
    ]);
    console.log(`${branches.length} branches created`);

    const cse = branches[0];
    const ece = branches[1];
    const mech = branches[2];

    const studentsData = [
        {
            name: 'Rahul Sharma', email: 'rahul.sharma@gmail.com', phone: '9876543210',
            rollNo: 'CSE001', admissionNo: 'ADM2024001', branch: cse._id, semester: 4,
            academicYear: '2024/2025', className: 'UG', section: 'A', gender: 'Male',
            dob: '2003-05-15', category: 'General',
            fatherName: 'Rajesh Sharma', fatherPhone: '9812345600', fatherOccupation: 'Business',
            motherName: 'Sunita Sharma', motherPhone: '9812345601', motherOccupation: 'Homemaker',
            guardianType: 'Father', guardianName: 'Rajesh Sharma', guardianPhone: '9812345600',
            guardianEmail: 'rajesh.sharma@gmail.com', guardianOccupation: 'Business',
            guardianAddress: '12 MG Road, Jaipur, Rajasthan 302001',
            bloodGroup: 'B+', height: '175', weight: '68',
            prevSchoolName: 'Delhi Public School, Jaipur', prevSchoolAddress: 'Tonk Road, Jaipur, Rajasthan',
            currentAddress: 'Room 101, Boys Hostel, College Campus, Jaipur',
            permanentAddress: '12 MG Road, Jaipur, Rajasthan 302001',
            hostelName: 'Vivekananda Hostel', roomNo: '101', docName: 'Aadhar Card',
            studentDetails: 'Merit scholarship student. Active in coding club.'
        },
        {
            name: 'Priya Singh', email: 'priya.singh@gmail.com', phone: '9876543211',
            rollNo: 'CSE002', admissionNo: 'ADM2024002', branch: cse._id, semester: 4,
            academicYear: '2024/2025', className: 'UG', section: 'A', gender: 'Female',
            dob: '2003-08-22', category: 'OBC',
            fatherName: 'Vikram Singh', fatherPhone: '9823456710', fatherOccupation: 'Government Employee',
            motherName: 'Anjali Singh', motherPhone: '9823456711', motherOccupation: 'Teacher',
            guardianType: 'Father', guardianName: 'Vikram Singh', guardianPhone: '9823456710',
            guardianEmail: 'vikram.singh@gmail.com', guardianOccupation: 'Government Employee',
            guardianAddress: '45 Sector 7, Chandigarh 160007',
            bloodGroup: 'O+', height: '162', weight: '54',
            prevSchoolName: 'Kendriya Vidyalaya, Chandigarh', prevSchoolAddress: 'Sector 35, Chandigarh',
            currentAddress: 'Room 205, Girls Hostel, College Campus, Jaipur',
            permanentAddress: '45 Sector 7, Chandigarh 160007',
            hostelName: 'Saraswati Hostel', roomNo: '205', docName: 'Aadhar Card',
            studentDetails: 'Class representative. Interested in AI/ML.'
        },
        {
            name: 'Amit Kumar', email: 'amit.kumar@gmail.com', phone: '9876543212',
            rollNo: 'ECE001', admissionNo: 'ADM2024003', branch: ece._id, semester: 3,
            academicYear: '2024/2025', className: 'UG', section: 'B', gender: 'Male',
            dob: '2004-01-10', category: 'SC',
            fatherName: 'Suresh Kumar', fatherPhone: '9834567820', fatherOccupation: 'Farmer',
            motherName: 'Meena Kumar', motherPhone: '9834567821', motherOccupation: 'Homemaker',
            guardianType: 'Father', guardianName: 'Suresh Kumar', guardianPhone: '9834567820',
            guardianEmail: 'suresh.kumar@gmail.com', guardianOccupation: 'Farmer',
            guardianAddress: 'Village Rampur, District Agra, UP 282001',
            bloodGroup: 'A+', height: '170', weight: '62',
            prevSchoolName: 'Agra Public School', prevSchoolAddress: 'Civil Lines, Agra, UP',
            currentAddress: 'Room 312, Boys Hostel, College Campus',
            permanentAddress: 'Village Rampur, District Agra, UP 282001',
            hostelName: 'Vivekananda Hostel', roomNo: '312', docName: 'Aadhar Card',
            studentDetails: 'SC category scholarship. Good in practical subjects.'
        },
        {
            name: 'Neha Verma', email: 'neha.verma@gmail.com', phone: '9876543213',
            rollNo: 'MECH001', admissionNo: 'ADM2024004', branch: mech._id, semester: 2,
            academicYear: '2024/2025', className: 'UG', section: 'C', gender: 'Female',
            dob: '2004-03-18', category: 'General',
            fatherName: 'Deepak Verma', fatherPhone: '9845678930', fatherOccupation: 'Engineer',
            motherName: 'Kavita Verma', motherPhone: '9845678931', motherOccupation: 'Doctor',
            guardianType: 'Mother', guardianName: 'Kavita Verma', guardianPhone: '9845678931',
            guardianEmail: 'kavita.verma@gmail.com', guardianOccupation: 'Doctor',
            guardianAddress: '78 Park Street, Kolkata 700016',
            bloodGroup: 'AB+', height: '158', weight: '52',
            prevSchoolName: "St. Xavier's School, Kolkata", prevSchoolAddress: 'Park Street, Kolkata 700016',
            currentAddress: 'Room 108, Girls Hostel, College Campus',
            permanentAddress: '78 Park Street, Kolkata 700016',
            hostelName: 'Saraswati Hostel', roomNo: '108', docName: 'Aadhar Card',
            studentDetails: 'One of few female students in Mechanical. Excellent academic record.'
        }
    ];

    for (const s of studentsData) {
        const pw = process.env.SEED_DEFAULT_PASSWORD || generateStrongPassword();
        const user = await User.create({ name: s.name, loginId: s.email, password: pw, role: 'student' });
        const student = await Student.create({ ...s, userId: user._id });
        user.refId = student._id;
        await user.save();
        const branchData = branches.find(b => b._id.equals(s.branch));
        await Fee.create({
            student: student._id,
            branch: s.branch,
            totalAmount: branchData.feeStructure.totalFee,
            paidAmount: Math.round(branchData.feeStructure.totalFee * 0.6),
            payments: [
                { amount: Math.round(branchData.feeStructure.totalFee * 0.4), method: 'Online', date: new Date('2024-07-10') },
                { amount: Math.round(branchData.feeStructure.totalFee * 0.2), method: 'Bank Transfer', date: new Date('2024-11-05') }
            ]
        });
        console.log(`Student seeded: ${s.name} (${s.email})`);
    }

    const teacherPw = process.env.SEED_DEFAULT_PASSWORD || generateStrongPassword();
    const tUser = await User.create({
        name: 'Dr. Suresh Patel',
        loginId: 'suresh.patel@gmail.com',
        password: teacherPw,
        role: 'teacher'
    });
    const teacher = await Teacher.create({
        name: 'Dr. Suresh Patel', email: 'suresh.patel@gmail.com',
        phone: '9876500001', employeeId: 'EMP001', branch: cse._id,
        subjects: ['Data Structures', 'Algorithms'],
        className: 'CS-4A', qualification: 'PhD in Computer Science', experience: '10 Years', salary: 75000,
        joiningDate: new Date('2018-07-15'), contractType: 'Permanent', shift: 'Morning Shift',
        workLocation: 'Main Campus, Building B',
        teacherDetails: 'Specializes in Advanced Algorithms. Head of the Programming Club.',
        gender: 'Male', dob: new Date('1982-04-12'), fatherName: 'Ramesh Patel', motherName: 'Kamala Patel',
        maritalStatus: 'Married', bloodGroup: 'B+', height: '175', weight: '70',
        docName: 'Aadhar & PAN', prevSchoolName: 'XYZ Institute of Technology', prevSchoolAddress: 'MG Road, Bangalore',
        currentAddress: 'A-45, Staff Quarters, College Campus', permanentAddress: '15 Gandhi Marg, Ahmedabad',
        address: 'A-45, Staff Quarters, College Campus',
        userId: tUser._id
    });
    tUser.refId = teacher._id;
    await tUser.save();
    console.log('Teacher seeded: Dr. Suresh Patel (suresh.patel@gmail.com)');
    console.log('Seeding complete.');
    process.exit(0);
};

seed().catch(err => {
    console.error('Seeding failed:', err.message);
    process.exit(1);
});

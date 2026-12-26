import TimetableClassManager from '../components/TimetableClassManager';

export default function CreateClass() {
    return (
        <div className="page">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Today Class</h1>
                    <p className="page-subtitle">Your Admin Timetable scheduled classes &amp; attendance</p>
                </div>
            </div>
            <TimetableClassManager />
        </div>
    );
}

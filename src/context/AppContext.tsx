"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { 
  onSnapshot, 
  collection, 
  addDoc, 
  updateDoc, 
  deleteDoc,
  doc, 
  query, 
  where,
  getDocs,
  getDoc,
  setDoc,
  arrayUnion,
  arrayRemove,
  Timestamp,
  orderBy,
  limit
} from "firebase/firestore";
import { initializeApp, getApp, getApps } from "firebase/app";
import { 
  signInWithEmailAndPassword, 
  signOut, 
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  getAuth,
  User as FirebaseUser 
} from "firebase/auth";
import { App as CapacitorApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { db, auth } from "@/lib/firebase";
import { toast } from "@/lib/toast-bus";
import { appConfig } from "@/configs/appConfig";
import { getLocalISODate, isExpiredAfter, isISODateOnOrBefore } from "@/lib/date-window";

// Secondary Auth instance to onboard users without logging out the admin
const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

const secondaryApp =
  getApps().find((a) => a.name === "onboarder") ?? initializeApp(firebaseConfig, "onboarder");
const onboardAuth = getAuth(secondaryApp);

export type UserRole = "admin" | "teacher" | "parent";

export const STANDARD_GRADES = ["LKG", "UKG", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th", "10th", "11th", "12th"];

// --- NEW DATA MODELS ---

export interface School {
  id: string;
  name: string;
  code: string;
  logoUrl?: string;
  themeColor?: string;
  features?: Record<string, boolean>;
  createdAt: Timestamp;
}

export interface UserProfile {
  id: string;
  schoolId: string;
  name: string;
  phone: string;
  email: string;
  password?: string;
  role: UserRole;
  photoUrl?: string;
  classIds?: string[]; // for teachers
  classTeacherClassIds?: string[]; // for teachers (classes where they are the class teacher)
  studentIds?: string[]; // for parents
  deviceToken?: string;
  createdAt: Timestamp;
}

export interface Student {
  id: string;
  schoolId: string;
  name: string;
  classId: string;
  parentId: string; // userId
  username?: string;
  password?: string;
  photoUrl?: string;
  /** Manually managed by teacher/admin */
  totalFee?: number;
  remainingFee?: number;
}

export interface StudentPersonalDetails {
  id: string;
  studentId: string;
  gender: "male" | "female";
  fatherName: string;
  motherName: string;
  bloodGroup: string;
  dateOfBirth: string;
  parentPhone: string;
  address: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type AttachmentType = "image" | "pdf" | "audio";

export interface Remark {
  id: string;
  studentId: string;
  teacherId: string;
  teacherName: string;
  message: string;
  type: "academic" | "behavior" | "general";
  attachmentUrl?: string;
  attachmentType?: AttachmentType;
  audioDurationSec?: number;
  createdAt: Timestamp;
}

export type LeaveApplicationStatus =
  | "pending_teacher"
  | "rejected_by_teacher"
  | "pending_admin"
  | "rejected_by_admin"
  | "approved";

export interface LeaveApplication {
  id: string;
  schoolId: string;
  studentId: string;
  classId: string;
  fromDate: string;
  toDate: string;
  reason: string;
  status: LeaveApplicationStatus;

  assignedTeacherId?: string;
  assignedTeacherName?: string;

  createdById: string;
  createdByName: string;
  createdByRole: UserRole;
  createdAt: Timestamp;

  teacherId?: string;
  teacherName?: string;
  teacherRemark?: string;
  teacherActionAt?: Timestamp;

  adminId?: string;
  adminName?: string;
  adminRemark?: string;
  adminActionAt?: Timestamp;
}

export interface NotificationItem {
  id: string;
  schoolId: string;
  title: string;
  message: string;
  type: "fee" | "general" | "instruction";
  targetType: "student" | "class";
  targetId: string;
  // Fee reminder metadata (only for type === "fee")
  feeAmount?: number;
  dueDate?: string; // YYYY-MM-DD
  paymentNote?: string;
  audienceScope?: "all" | "selected";
  targetStudentIds?: string[];
  attachmentUrl?: string;
  attachmentType?: AttachmentType;
  audioDurationSec?: number;
  createdById: string;
  createdByName: string;
  createdByRole: UserRole;
  createdAt: Timestamp;
  isRead?: boolean;
}

export interface ClassRoom {
  id: string;
  schoolId: string;
  name: string; // e.g. "10"
  section: string; // e.g. "A"

  classTeacherId?: string;
  classTeacherName?: string;
}

export interface Announcement {
  id: string;
  schoolId: string;
  title: string;
  message: string;
  createdBy: string;
  createdAt: Timestamp;
}
export interface Circular {
  id: string;
  schoolId: string;
  title: string;
  content: string;
  /** Optional longer body; falls back to `content` in UI when missing */
  description?: string;
  targetAudience: "teachers" | "parents" | "both";
  /** @deprecated prefer attachmentUrl + attachmentType */
  imageUrl?: string;
  attachmentUrl?: string;
  attachmentType?: AttachmentType;
  audioDurationSec?: number;
  createdBy: string;
  /** Same as createdBy (user id); set for new Cloudinary-based uploads */
  uploadedBy?: string;
  createdAt: Timestamp;
}

export interface ClassTimetable {
  id: string;
  schoolId: string;
  classId: string;
  attachmentUrl: string;
  attachmentType: "image" | "pdf";
  uploadedBy: string;
  updatedAt: Timestamp;
}

export interface Exam {
  id: string;
  schoolId: string;
  name: string;
  fromDate: string; // YYYY-MM-DD
  toDate: string; // YYYY-MM-DD
  attachmentUrl?: string;
  attachmentType?: "image" | "pdf";
  createdBy: string;
  createdAt: Timestamp;
}

export interface Homework {
  id: string;
  schoolId: string;
  classId: string;
  className: string;
  subject: string;
  task: string;
  issueDate: string; // YYYY-MM-DD
  dueDate: string;
  priority: "High" | "Medium" | "Low";
  color: string;
  createdBy: string;
  createdAt: Timestamp;
}

export interface HomeworkStatus {
  id: string; // studentId_homeworkId
  status: "Pending" | "Completed";
}

export interface AttendanceRecord {
  id: string;
  schoolId: string;
  classId: string;
  date: string; // YYYY-MM-DD
  records: { studentId: string; status: "present" | "absent" | "late" }[];
  markedBy: string;
}

export interface DiaryEntry {
  id: string;
  schoolId: string;
  subject: string;
  task: string;
  issueDate: string; // YYYY-MM-DD
  dueDate: string;
  priority: "High" | "Medium" | "Low";
  status: "Pending" | "Completed";
  color: string;
}

export interface SkillStat {
  label: string;
  value: number;
  color: string;
  bgColor: string;
}

interface AppContextType {
  isLoggedIn: boolean;
  userRole: UserRole | null;
  user: UserProfile | null;
  school: School | null;
  activeTab: string;
  navigationHistory: string[];
  studentDetailReturnTab: string;
  students: Student[];
  classes: ClassRoom[];
  announcements: Announcement[];
  homework: Homework[];
  homeworkStatus: Record<string, "Pending" | "Completed">;
  attendance: AttendanceRecord[];
  diaryEntries: DiaryEntry[];
  usersList: UserProfile[];
  circulars: Circular[];
  timetables: ClassTimetable[];
  exams: Exam[];
  skillStats: SkillStat[];
  studentDetails: StudentPersonalDetails[];
  remarks: Remark[];
  leaveApplications: LeaveApplication[];
  notifications: NotificationItem[];
  selectedExam: Exam | null;
  selectedStudent: Student | null;
  selectedTeacher: UserProfile | null;
  selectedHomework: Homework | null;
  loading: boolean;
  isFeatureEnabled: (featureId: string) => boolean;
  login: (schoolCode: string, email: string, password: string) => Promise<boolean>;
  logout: () => void;
  setActiveTab: (tab: string) => void;
  setActiveTabWithHistory: (tab: string) => void;
  handleGoBack: () => void;
  setStudentDetailReturnTab: (tab: string) => void;
  setSelectedStudent: (student: Student | null) => void;
  setSelectedTeacher: (teacher: UserProfile | null) => void;
  setSelectedHomework: (homework: Homework | null) => void;
  setSelectedExam: (exam: Exam | null) => void;
  addStudent: (data: { name: string; classId: string; username: string; gender: "male" | "female"; password?: string }) => Promise<void>;
  addClass: (c: Omit<ClassRoom, "id" | "schoolId">) => Promise<void>;
  sendAnnouncement: (title: string, message: string) => Promise<void>;
  assignHomework: (data: Omit<Homework, "id" | "schoolId" | "createdBy" | "createdAt">) => Promise<void>;
  markAttendance: (classId: string, date: string, records: AttendanceRecord["records"]) => Promise<void>;
  toggleDiaryEntry: (id: string) => Promise<void>;
  updateTeacherClasses: (teacherId: string, classIds: string[]) => Promise<void>;
  setClassTeacherForClass: (classId: string, teacherId: string | null) => Promise<void>;
  setTeacherAsClassTeacher: (teacherId: string, classIds: string[]) => Promise<void>;
  onboardUser: (name: string, email: string, role: UserRole, password?: string, classIds?: string[]) => Promise<void>;
  updateStudent: (id: string, data: Partial<Student>) => Promise<void>;
  deleteStudent: (id: string) => Promise<void>;
  updateClass: (id: string, data: Partial<ClassRoom>) => Promise<void>;
  deleteClass: (id: string) => Promise<void>;
  updateUserProfile: (id: string, data: Partial<UserProfile>) => Promise<void>;
  deleteUser: (id: string) => Promise<void>;
  sendCircular: (data: Omit<Circular, "id" | "schoolId" | "createdBy" | "createdAt" | "uploadedBy">) => Promise<void>;
  deleteCircular: (id: string) => Promise<void>;
  upsertClassTimetable: (classId: string, data: { attachmentUrl: string; attachmentType: "image" | "pdf" }) => Promise<void>;
  deleteClassTimetable: (classId: string) => Promise<void>;
  selectedCircular: Circular | null;
  setSelectedCircular: (c: Circular | null) => void;
  updateStudentPersonalDetails: (studentId: string, data: Omit<StudentPersonalDetails, "id" | "studentId" | "createdAt" | "updatedAt">) => Promise<void>;
  sendRemark: (
    studentId: string,
    message: string,
    type: "academic" | "behavior" | "general",
    attachment?: { attachmentUrl?: string; attachmentType?: AttachmentType; audioDurationSec?: number }
  ) => Promise<void>;
  getStudentRemarks: (studentId: string) => Remark[];
  applyLeave: (data: { studentId: string; fromDate: string; toDate: string; reason: string }) => Promise<void>;
  teacherReviewLeave: (leaveId: string, data: { decision: "approve" | "reject"; remark?: string }) => Promise<void>;
  adminReviewLeave: (leaveId: string, data: { decision: "approve" | "reject"; remark?: string }) => Promise<void>;
  createExam: (data: { name: string; fromDate: string; toDate: string; attachmentUrl?: string; attachmentType?: "image" | "pdf" }) => Promise<void>;
  deleteExam: (examId: string) => Promise<void>;
  sendNotification: (data: {
    title: string;
    message: string;
    type: "fee" | "general" | "instruction";
    targetType: "student" | "class";
    targetId: string;
    feeAmount?: number;
    dueDate?: string;
    paymentNote?: string;
    audienceScope?: "all" | "selected";
    targetStudentIds?: string[];
    attachmentUrl?: string;
    attachmentType?: AttachmentType;
    audioDurationSec?: number;
  }) => Promise<void>;
  markNotificationsAsRead: (notificationIds?: string[]) => Promise<void>;
  showAlert: (title: string, message: string, type?: "success" | "error") => void;
  showConfirm: (title: string, message: string, onConfirm: () => void) => void;
  modal: { title: string; message: string; type: "success" | "error" | "confirm"; onConfirm?: () => void } | null;
  hideModal: () => void;
}

const AppContext = createContext<AppContextType | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [userRole, setUserRole] = useState<UserRole | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [school, setSchool] = useState<School | null>(null);
  const [activeTab, setActiveTab] = useState("home");
  const [navigationHistory, setNavigationHistory] = useState<string[]>(["home"]);
  const [studentDetailReturnTab, setStudentDetailReturnTab] = useState<string>("home");
  
  // Enhanced setActiveTab that tracks navigation history
  const setActiveTabWithHistory = (tab: string) => {
    setNavigationHistory(prev => {
      const newHistory = [...prev];
      if (newHistory[newHistory.length - 1] !== tab) {
        newHistory.push(tab);
      }
      return newHistory;
    });
    setActiveTab(tab);
  };

  // Backward-compatible alias used across existing screens
  const setActiveTabCompat = (tab: string) => setActiveTabWithHistory(tab);
  
  const handleGoBack = useCallback(() => {
    setNavigationHistory(prev => {
      if (prev.length <= 1) {
        setActiveTab("home");
        return ["home"];
      }
      const newHistory = prev.slice(0, -1);
      const previousTab = newHistory[newHistory.length - 1];
      setActiveTab(previousTab);
      return newHistory;
    });
  }, []);
  const [loading, setLoading] = useState(true);
  const [circulars, setCirculars] = useState<Circular[]>([]);
  const [timetables, setTimetables] = useState<ClassTimetable[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [selectedCircular, setSelectedCircular] = useState<Circular | null>(null);
  const [selectedExam, setSelectedExam] = useState<Exam | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [homework, setHomework] = useState<Homework[]>([]);
  const [homeworkStatus, setHomeworkStatus] = useState<Record<string, "Pending" | "Completed">>({});
  const [selectedHomework, setSelectedHomework] = useState<Homework | null>(null);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [diaryEntries, setDiaryEntries] = useState<DiaryEntry[]>([]);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [studentDetails, setStudentDetails] = useState<StudentPersonalDetails[]>([]);
  const [remarks, setRemarks] = useState<Remark[]>([]);
  const [leaveApplications, setLeaveApplications] = useState<LeaveApplication[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [selectedTeacher, setSelectedTeacher] = useState<UserProfile | null>(null);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const listenerPromise = CapacitorApp.addListener("backButton", ({ canGoBack }) => {
      // Use app tab history first, and only close app from the home/root screen.
      if (activeTab !== "home") {
        handleGoBack();
        return;
      }
      if (!canGoBack) {
        CapacitorApp.exitApp();
      }
    });

    return () => {
      listenerPromise.then((listener) => listener.remove()).catch(() => undefined);
    };
  }, [activeTab, handleGoBack]);

  const skillStats: SkillStat[] = [
    { label: "Concept Clarity", value: 88, color: "text-indigo-600", bgColor: "bg-indigo-50" },
    { label: "Critical Thinking", value: 72, color: "text-violet-600", bgColor: "bg-violet-50" },
    { label: "Consistency", value: 95, color: "text-blue-600", bgColor: "bg-blue-50" },
    { label: "Application", value: 80, color: "text-emerald-600", bgColor: "bg-emerald-50" },
  ];

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      console.log("Auth State Changed:", fbUser?.email);
      if (fbUser) {
        try {
          // Fetch user profile from Firestore
          const userDocRef = doc(db, "users", fbUser.uid);
          const userDocSnap = await getDoc(userDocRef);
          
          if (userDocSnap.exists()) {
            const userData = { id: userDocSnap.id, ...userDocSnap.data() } as UserProfile;
            console.log("User Data Loaded:", userData.role, "School:", userData.schoolId);
            console.log("Full user data:", userData);
            setUser(userData);
            setUserRole(userData.role);
            
            if (userData.schoolId) {
              // Fetch school data - try direct document reference first
              try {
                const schoolDocRef = doc(db, "schools", userData.schoolId);
                const schoolDocSnap = await getDoc(schoolDocRef);
                
                if (schoolDocSnap.exists()) {
                  const schoolData = { id: schoolDocSnap.id, ...schoolDocSnap.data() } as School;
                  console.log("School data loaded:", schoolData.name);
                  setSchool(schoolData);
                  setIsLoggedIn(true);
                  console.log("Login successful! User is now logged in.");
                } else {
                  // Fallback: query by 'id' field
                  const schoolQ = query(collection(db, "schools"), where("id", "==", userData.schoolId));
                  const schoolDoc = await getDocs(schoolQ);
                  
                  if (!schoolDoc.empty) {
                    const schoolData = { id: schoolDoc.docs[0].id, ...schoolDoc.docs[0].data() } as School;
                    setSchool(schoolData);
                    setIsLoggedIn(true);
                  } else {
                    console.warn("School not found for ID:", userData.schoolId);
                  }
                }
              } catch (error) {
                console.error("Error fetching school:", error);
              }
            } else {
              console.warn("User has no schoolId:", userData.id);
            }
          } else {
            console.warn("No user profile found for email:", fbUser.email);
            // If no profile, we can't really do much in a multi-tenant app
            setIsLoggedIn(false);
          }
        } catch (err) {
          console.error("Error fetching user profile:", err);
        }
      } else {
        setIsLoggedIn(false);
        setUser(null);
        setUserRole(null);
        setSchool(null);
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // Data Listeners (Scoped by School)
  useEffect(() => {
    if (!isLoggedIn || !school) return;

    const qOptions = [where("schoolId", "==", school.id)];

    const unsubStudents = onSnapshot(query(collection(db, "students"), ...qOptions), (snap) => {
      setStudents(snap.docs.map(d => ({ id: d.id, ...d.data() } as Student)));
    });

    const unsubClasses = onSnapshot(query(collection(db, "classes"), ...qOptions), (snap) => {
      setClasses(snap.docs.map(d => ({ id: d.id, ...d.data() } as ClassRoom)));
    });

    const unsubAnnouncements = onSnapshot(query(collection(db, "announcements"), ...qOptions), (snap) => {
      setAnnouncements(snap.docs.map(d => ({ id: d.id, ...d.data() } as Announcement)));
    });

    const unsubHomework = onSnapshot(query(collection(db, "homework"), ...qOptions), (snap) => {
      setHomework(snap.docs.map(d => ({ id: d.id, ...d.data() } as Homework)));
    });

    const unsubAttendance = onSnapshot(query(collection(db, "attendance"), ...qOptions), (snap) => {
      setAttendance(snap.docs.map(d => ({ id: d.id, ...d.data() } as AttendanceRecord)));
    });

    // Listen to homework status for this user (if parent/student)
    const unsubStatus = user ? onSnapshot(query(collection(db, "homeworkStatus"), where("userId", "==", user.id)), (snap) => {
      const statusMap: Record<string, "Pending" | "Completed"> = {};
      snap.docs.forEach(d => {
        const data = d.data();
        statusMap[data.homeworkId] = data.status;
      });
      setHomeworkStatus(statusMap);
    }) : () => {};

    // Compute diaryEntries based on homework and status
    const unsubDiary = () => {
      // We'll use a useEffect to update diaryEntries whenever homework or homeworkStatus changes
    };

    // Fetch all users in school for admin/management purposes
    const unsubUsers = onSnapshot(query(collection(db, "users"), ...qOptions), (snap) => {
      setUsersList(snap.docs.map(d => ({ id: d.id, ...d.data() } as UserProfile)));
    });

    const unsubCirculars = onSnapshot(query(collection(db, "circulars"), ...qOptions), (snap) => {
      const sorted = snap.docs
        .map(d => ({ id: d.id, ...d.data() } as Circular))
        .sort((a, b) => b.createdAt.seconds - a.createdAt.seconds);
      setCirculars(sorted);
    });

    const unsubTimetables = onSnapshot(query(collection(db, "timetables"), ...qOptions), (snap) => {
      setTimetables(snap.docs.map((d) => ({ id: d.id, ...d.data() } as ClassTimetable)));
    });

    const unsubExams = onSnapshot(query(collection(db, "exams"), ...qOptions), (snap) => {
      const sorted = snap.docs
        .map((d) => ({ id: d.id, ...d.data() } as Exam))
        .sort((a, b) => b.createdAt.seconds - a.createdAt.seconds);
      setExams(sorted);
    });

    const unsubStudentDetails = onSnapshot(query(collection(db, "studentDetails"), ...qOptions), (snap) => {
      setStudentDetails(snap.docs.map(d => ({ id: d.id, ...d.data() } as StudentPersonalDetails)));
    });

    const unsubRemarks = onSnapshot(query(collection(db, "remarks"), ...qOptions), (snap) => {
      const sorted = snap.docs
        .map(d => ({ id: d.id, ...d.data() } as Remark))
        .sort((a, b) => b.createdAt.seconds - a.createdAt.seconds);
      setRemarks(sorted);
    });

    const unsubLeaveApplications = onSnapshot(query(collection(db, "leaveApplications"), ...qOptions), (snap) => {
      const sorted = snap.docs
        .map(d => ({ id: d.id, ...d.data() } as LeaveApplication))
        .sort((a, b) => b.createdAt.seconds - a.createdAt.seconds);
      setLeaveApplications(sorted);
    });

    const unsubNotifications = onSnapshot(query(collection(db, "notifications"), ...qOptions), (snap) => {
      const sorted = snap.docs
        .map(d => ({ id: d.id, ...d.data() } as NotificationItem))
        .sort((a, b) => b.createdAt.seconds - a.createdAt.seconds);
      setNotifications(sorted);
    });

    return () => {
      unsubStudents(); unsubClasses(); unsubAnnouncements(); unsubHomework(); unsubAttendance(); unsubStatus(); unsubUsers(); unsubCirculars(); unsubTimetables(); unsubExams(); unsubStudentDetails(); unsubRemarks(); unsubLeaveApplications(); unsubNotifications();
    };
  }, [isLoggedIn, school, user]);

  // Derived diaryEntries logic
  useEffect(() => {
    if (!user) {
      setDiaryEntries([]);
      return;
    }

    const today = getLocalISODate();

    let targetClassId = "";
    if (userRole === "parent") {
      const student = students.find(s => s.parentId === user.id);
      targetClassId = student?.classId || "";
    } else if (userRole === "teacher") {
      // Teachers see all homework assigned in their classes
      setDiaryEntries(
        homework
          .filter((h) => user.classIds?.includes(h.classId))
          .filter((h) => isISODateOnOrBefore((h as any).issueDate || h.dueDate, today))
          .map(
            (h) =>
              ({
                ...h,
                issueDate: (h as any).issueDate || h.dueDate,
                status: isExpiredAfter(today, h.dueDate) ? "Completed" : "Pending",
              } as DiaryEntry)
          )
      );
      return;
    }

    if (targetClassId) {
      const entries = homework
        .filter((h) => h.classId === targetClassId)
        .filter((h) => isISODateOnOrBefore((h as any).issueDate || h.dueDate, today))
        .map(
          (h) =>
            ({
              ...h,
              issueDate: (h as any).issueDate || h.dueDate,
              status:
                homeworkStatus[h.id] === "Completed" || isExpiredAfter(today, h.dueDate)
                  ? "Completed"
                  : "Pending",
            } as DiaryEntry)
        );
      setDiaryEntries(entries);
    } else if (homework.length > 0 && userRole === "parent") {
       // Fallback for demo if students list is still loading
       setDiaryEntries(
         homework
           .filter((h) => isISODateOnOrBefore((h as any).issueDate || h.dueDate, today))
           .map(
             (h) =>
               ({
                 ...h,
                 issueDate: (h as any).issueDate || h.dueDate,
                 status:
                   homeworkStatus[h.id] === "Completed" || isExpiredAfter(today, h.dueDate)
                     ? "Completed"
                     : "Pending",
               } as DiaryEntry)
           )
       );
    }
  }, [homework, homeworkStatus, user, userRole, students]);

  const isFeatureEnabled = (featureId: string): boolean => {
    if (featureId in appConfig.features && appConfig.features[featureId] === false) return false;
    if (!school?.features) return true; // backward-compat: no config = all on
    if (featureId in school.features) return school.features[featureId];
    return true;
  };

  const login = async (schoolCode: string, email: string, password: string): Promise<boolean> => {
    if (!schoolCode || !email) return false;
    
    let schoolSnap;
    try {
      // 1. Verify school code
      const schoolQ = query(collection(db, "schools"), where("code", "==", schoolCode));
      schoolSnap = await getDocs(schoolQ);
      if (schoolSnap.empty) {
        console.error("Invalid school code");
        return false;
      }

      // 2. Check if user exists with the provided email (for admin accounts)
      let finalEmail = email;
      if (!email.includes("@")) {
        // For username-based login (parents/students), construct email
        finalEmail = `${email.toLowerCase()}@${schoolCode.toLowerCase()}.com`;
      }

      // Try to authenticate with the determined email
      await signInWithEmailAndPassword(auth, finalEmail, password);
      return true;
    } catch (error: any) {
      console.error("Login error:", error);
      
      // If email login fails and the input was a username, try the other approach
      if (!email.includes("@") && error.code === "auth/user-not-found" && schoolSnap) {
        try {
          // Check if there's a user profile with this username as email
          const userQ = query(collection(db, "users"), where("email", "==", email), where("schoolId", "==", schoolSnap.docs[0].id));
          const userDoc = await getDocs(userQ);
          
          if (!userDoc.empty) {
            // User exists with this email, try authenticating directly
            await signInWithEmailAndPassword(auth, email, password);
            return true;
          }
        } catch (retryError) {
          console.error("Retry login error:", retryError);
        }
      }
      
      return false;
    }
  };

  const logout = async () => {
    await signOut(auth);
    setActiveTabWithHistory("home");
  };

  // Navigation functions
  const navigateToTab = (tab: string) => {
    setNavigationHistory(prev => {
      const newHistory = [...prev];
      if (newHistory[newHistory.length - 1] !== tab) {
        newHistory.push(tab);
      }
      return newHistory;
    });
    setActiveTab(tab);
  };

  const goBack = () => {
    setNavigationHistory(prev => {
      if (prev.length <= 1) {
        setActiveTab("home");
        return ["home"];
      }
      const newHistory = prev.slice(0, -1);
      const previousTab = newHistory[newHistory.length - 1];
      setActiveTab(previousTab);
      return newHistory;
    });
  };

  // --- CRUD FUNCTIONS ---

  const addStudent = async (data: { name: string; classId: string; username: string; gender: "male" | "female"; password?: string }) => {
    if (!school) return;
    const pass = data.password || "password123";
    
    if (pass.length < 6) {
      showAlert("Weak Password", "Password must be at least 6 characters.", "error");
      throw new Error("Weak password");
    }
    if (!data.gender) {
      showAlert("Missing Info", "Gender is required.", "error");
      throw new Error("Missing gender");
    }

    try {
      const email = `${data.username.toLowerCase().replace(/\s/g, "")}@${school.code.toLowerCase()}.com`;

      // 1. Create Parent Auth Account
      const userCred = await createUserWithEmailAndPassword(onboardAuth, email, pass);
      const parentUid = userCred.user.uid;

      // 2. Create Parent Profile
      await setDoc(doc(db, "users", parentUid), {
        schoolId: school.id,
        name: `${data.name}'s Parent`,
        email: email,
        password: pass,
        role: "parent",
        studentIds: [], // We'll fill this or just use parentId in student doc
        createdAt: Timestamp.now()
      });

      // 3. Create Student Doc
      const studentRef = await addDoc(collection(db, "students"), {
        schoolId: school.id,
        classId: data.classId,
        name: data.name,
        parentId: parentUid,
        username: data.username,
        password: pass,
        createdAt: Timestamp.now()
      });

      // 4. Create minimal personal details with required gender
      await addDoc(collection(db, "studentDetails"), {
        studentId: studentRef.id,
        schoolId: school.id,
        gender: data.gender,
        fatherName: "",
        motherName: "",
        bloodGroup: "",
        dateOfBirth: "",
        parentPhone: "",
        address: "",
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
      });

      toast.success(
        `Account created for ${data.name}. Username: ${data.username} · Password: ${pass}`,
        "Student created"
      );
    } catch (err: any) {
      console.error(err);
      showAlert("Failed to add student", err.message, "error");
      throw err;
    }
  };

  const addClass = async (c: Omit<ClassRoom, "id" | "schoolId">) => {
    if (!school) return;
    const teacherId = (c.classTeacherId || "").trim();
    const teacher = teacherId ? usersList.find((u) => u.id === teacherId) : null;
    const teacherName = (c.classTeacherName || teacher?.name || "").trim();

    const ref = await addDoc(collection(db, "classes"), {
      ...c,
      schoolId: school.id,
      classTeacherId: teacherId || "",
      classTeacherName: teacherName || "",
    });

    if (teacherId) {
      await updateDoc(doc(db, "users", teacherId), {
        classTeacherClassIds: arrayUnion(ref.id),
      });
    }
    toast.success("Class created successfully.", "Class created");
  };

  const sendAnnouncement = async (title: string, message: string) => {
    if (!school || !user) return;
    await addDoc(collection(db, "announcements"), {
      schoolId: school.id,
      title,
      message,
      createdBy: user.id,
      createdAt: Timestamp.now()
    });
  };

  const assignHomework = async (data: Omit<Homework, "id" | "schoolId" | "createdBy" | "createdAt">) => {
    if (!school || !user) return;
    await addDoc(collection(db, "homework"), {
      ...data,
      schoolId: school.id,
      createdBy: user.id,
      createdAt: Timestamp.now()
    });
    toast.success(`Homework assigned for ${data.className}.`, "Homework assigned");
  };

  const markAttendance = async (classId: string, date: string, records: AttendanceRecord["records"]) => {
    if (!school || !user) return;
    // Follow the "one doc per class per day" rule
    const q = query(collection(db, "attendance"), where("schoolId", "==", school.id), where("classId", "==", classId), where("date", "==", date));
    const snap = await getDocs(q);
    
    if (snap.empty) {
      await addDoc(collection(db, "attendance"), {
        schoolId: school.id,
        classId,
        date,
        records,
        markedBy: user.id,
        createdAt: Timestamp.now()
      });
    } else {
      await updateDoc(doc(db, "attendance", snap.docs[0].id), { records, markedBy: user.id });
    }
  };

  const toggleDiaryEntry = async (id: string) => {
    if (!user) return;
    const currentStatus = homeworkStatus[id] || "Pending";
    const newStatus = currentStatus === "Completed" ? "Pending" : "Completed";

    // Store status in a document keyed by userId_homeworkId
    const statusId = `${user.id}_${id}`;
    await setDoc(doc(db, "homeworkStatus", statusId), {
      userId: user.id,
      homeworkId: id,
      status: newStatus,
      updatedAt: Timestamp.now()
    });
  };

  const updateTeacherClasses = async (teacherId: string, classIds: string[]) => {
    if (!school) return;
    await updateDoc(doc(db, "users", teacherId), { classIds });
  };

  const setClassTeacherForClass = async (classId: string, teacherId: string | null) => {
    if (!school) return;
    if (!classId) return;

    const classRef = doc(db, "classes", classId);
    const classSnap = await getDoc(classRef);
    const existing = classSnap.exists() ? ({ id: classSnap.id, ...classSnap.data() } as ClassRoom) : null;
    const previousTeacherId = (existing?.classTeacherId || "").trim();

    const nextTeacherId = (teacherId || "").trim();
    const nextTeacher = nextTeacherId ? usersList.find((u) => u.id === nextTeacherId) : null;
    const nextTeacherName = nextTeacher?.name || "";

    await updateDoc(classRef, {
      classTeacherId: nextTeacherId || "",
      classTeacherName: nextTeacherName || "",
    } as Partial<ClassRoom>);

    if (previousTeacherId && previousTeacherId !== nextTeacherId) {
      await updateDoc(doc(db, "users", previousTeacherId), {
        classTeacherClassIds: arrayRemove(classId),
      });
    }
    if (nextTeacherId && previousTeacherId !== nextTeacherId) {
      await updateDoc(doc(db, "users", nextTeacherId), {
        classTeacherClassIds: arrayUnion(classId),
      });
    }
  };

  const setTeacherAsClassTeacher = async (teacherId: string, classIds: string[]) => {
    if (!school) return;
    if (!teacherId) return;

    const normalized = Array.from(new Set((classIds || []).filter(Boolean)));
    const teacher = usersList.find((u) => u.id === teacherId);
    const teacherName = teacher?.name || "";

    const currentlyAssignedClassIds = classes
      .filter((c) => (c.classTeacherId || "").trim() === teacherId)
      .map((c) => c.id);

    const toUnassign = currentlyAssignedClassIds.filter((id) => !normalized.includes(id));
    const toAssign = normalized.filter((id) => !currentlyAssignedClassIds.includes(id));

    for (const classId of toUnassign) {
      await updateDoc(doc(db, "classes", classId), {
        classTeacherId: "",
        classTeacherName: "",
      } as Partial<ClassRoom>);
    }

    for (const classId of toAssign) {
      await updateDoc(doc(db, "classes", classId), {
        classTeacherId: teacherId,
        classTeacherName: teacherName,
      } as Partial<ClassRoom>);
    }

    await updateDoc(doc(db, "users", teacherId), {
      classTeacherClassIds: normalized,
    } as Partial<UserProfile>);
  };

  const onboardUser = async (name: string, email: string, role: UserRole, password?: string, classIds: string[] = []) => {
    if (!school) return;
    const pass = password || "password123";
    
    if (pass.length < 6) {
      showAlert("Weak Password", "Password must be at least 6 characters.", "error");
      throw new Error("Weak password");
    }

    try {
      // 1. Create real Auth account
      const userCred = await createUserWithEmailAndPassword(onboardAuth, email, pass);
      const uid = userCred.user.uid;

      // 2. Create profile in 'users' collection
      await setDoc(doc(db, "users", uid), {
        schoolId: school.id,
        name,
        email,
        password: pass,
        role,
        classIds: classIds,
        studentIds: [],
        createdAt: Timestamp.now()
      });
      console.log(`Successfully onboarded ${role}: ${email}`);
      toast.success(`${name} added as ${role}.`, role === "admin" ? "Admin created" : "Teacher created");
    } catch (err) {
      console.error("Onboarding failed:", err);
      throw err;
    }
  };

  const updateStudent = async (id: string, data: Partial<Student>) => {
    console.log("AppContext: updateStudent called for ID:", id, "data:", data);
    await updateDoc(doc(db, "students", id), data);
    console.log("AppContext: Database updated for student ID:", id);
    // Optimistically reflect the change in local state immediately (onSnapshot will confirm)
    setStudents((prev) => {
      const updated = prev.map((s) => (s.id === id ? { ...s, ...data } : s));
      console.log("AppContext: Local students array updated, new photoUrl for student", id, ":", updated.find(s => s.id === id)?.photoUrl);
      return updated;
    });
  };


  const deleteStudent = async (id: string) => {
    await deleteDoc(doc(db, "students", id));
  };

  const updateClass = async (id: string, data: Partial<ClassRoom>) => {
    await updateDoc(doc(db, "classes", id), data);
  };

  const deleteClass = async (id: string) => {
    if (school) {
      const classStudentsQ = query(
        collection(db, "students"),
        where("schoolId", "==", school.id),
        where("classId", "==", id)
      );
      const classStudentsSnap = await getDocs(classStudentsQ);
      for (const studentDoc of classStudentsSnap.docs) {
        await updateDoc(doc(db, "students", studentDoc.id), { classId: "" });
      }
    }

    const classRef = doc(db, "classes", id);
    const classSnap = await getDoc(classRef);
    const existing = classSnap.exists() ? ({ id: classSnap.id, ...classSnap.data() } as ClassRoom) : null;
    const teacherId = (existing?.classTeacherId || "").trim();
    if (teacherId) {
      await updateDoc(doc(db, "users", teacherId), {
        classTeacherClassIds: arrayRemove(id),
      });
    }
    await deleteDoc(doc(db, "classes", id));
  };

  const updateUserProfile = async (id: string, data: Partial<UserProfile>) => {
    await updateDoc(doc(db, "users", id), data);
    if (user?.id === id) {
      setUser((prev) => (prev ? { ...prev, ...data } : prev));
    }
  };

  const deleteUser = async (id: string) => {
    // If this user is a class teacher anywhere, unassign them first.
    const impacted = classes.filter((c) => (c.classTeacherId || "").trim() === id);
    for (const c of impacted) {
      await updateDoc(doc(db, "classes", c.id), {
        classTeacherId: "",
        classTeacherName: "",
      } as Partial<ClassRoom>);
    }
    await deleteDoc(doc(db, "users", id));
  };

  const sendCircular = async (data: Omit<Circular, "id" | "schoolId" | "createdBy" | "createdAt" | "uploadedBy">) => {
    if (!school || !user) return;
    
    const cleanData = Object.fromEntries(Object.entries(data).filter(([_, v]) => v !== undefined));

    await addDoc(collection(db, "circulars"), {
      ...cleanData,
      schoolId: school.id,
      createdBy: user.id,
      uploadedBy: user.id,
      createdAt: Timestamp.now()
    });
    toast.success("Circular published.", "Circular uploaded");
  };

  const upsertClassTimetable = async (classId: string, data: { attachmentUrl: string; attachmentType: "image" | "pdf" }) => {
    if (!school || !user) return;
    
    const docData: any = {
      schoolId: school.id,
      classId,
      uploadedBy: user.id,
      updatedAt: Timestamp.now(),
    };
    if (data.attachmentUrl !== undefined) docData.attachmentUrl = data.attachmentUrl;
    if (data.attachmentType !== undefined) docData.attachmentType = data.attachmentType;

    await setDoc(
      doc(db, "timetables", classId),
      docData,
      { merge: true }
    );
    toast.success("Timetable updated for this class.", "Timetable saved");
  };

  const deleteClassTimetable = async (classId: string) => {
    if (!school || !user) return;
    await deleteDoc(doc(db, "timetables", classId));
    toast.success("Timetable deleted successfully.", "Timetable removed");
  };

  const deleteCircular = async (id: string) => {
    await deleteDoc(doc(db, "circulars", id));
  };

  const createExam = async (data: { name: string; fromDate: string; toDate: string; attachmentUrl?: string; attachmentType?: "image" | "pdf" }) => {
    if (!school || !user) return;
    if (!data.name.trim() || !data.fromDate || !data.toDate) return;
    
    const docData: any = {
      schoolId: school.id,
      name: data.name.trim(),
      fromDate: data.fromDate,
      toDate: data.toDate,
      createdBy: user.id,
      createdAt: Timestamp.now(),
    };
    if (data.attachmentUrl !== undefined) docData.attachmentUrl = data.attachmentUrl;
    if (data.attachmentType !== undefined) docData.attachmentType = data.attachmentType;

    await addDoc(collection(db, "exams"), docData);
    toast.success("Exam published.", "Exam created");
  };

  const deleteExam = async (examId: string) => {
    if (!school || !user) return;
    await deleteDoc(doc(db, "exams", examId));
    toast.success("Exam deleted.", "Removed");
  };

  const updateStudentPersonalDetails = async (studentId: string, data: Omit<StudentPersonalDetails, "id" | "studentId" | "createdAt" | "updatedAt">) => {
    if (!school) return;
    
    const existingDoc = await getDocs(query(collection(db, "studentDetails"), where("studentId", "==", studentId)));
    
    if (!existingDoc.empty) {
      // Update existing document
      await updateDoc(doc(db, "studentDetails", existingDoc.docs[0].id), {
        ...data,
        updatedAt: Timestamp.now()
      });
    } else {
      // Create new document
      await addDoc(collection(db, "studentDetails"), {
        ...data,
        studentId,
        schoolId: school.id,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now()
      });
    }
  };

  const sendRemark = async (
    studentId: string,
    message: string,
    type: "academic" | "behavior" | "general",
    attachment?: { attachmentUrl?: string; attachmentType?: AttachmentType; audioDurationSec?: number }
  ) => {
    if (!school || !user) return;

    const hasAttachment = Boolean(attachment?.attachmentUrl);
    const trimmed = message.trim();
    if (!trimmed && !hasAttachment) return;

    const fallback =
      attachment?.attachmentType === "audio"
        ? "[Voice message]"
        : attachment?.attachmentType === "pdf"
          ? "[PDF attachment]"
          : "[Attachment]";

    const docData: any = {
      schoolId: school.id,
      studentId,
      teacherId: user.id,
      teacherName: user.name,
      message: trimmed || fallback,
      type,
      createdAt: Timestamp.now()
    };

    if (attachment?.attachmentUrl !== undefined) docData.attachmentUrl = attachment.attachmentUrl;
    if (attachment?.attachmentType !== undefined) docData.attachmentType = attachment.attachmentType;
    if (attachment?.audioDurationSec !== undefined) docData.audioDurationSec = attachment.audioDurationSec;

    await addDoc(collection(db, "remarks"), docData);
  };

  const getStudentRemarks = (studentId: string) => {
    return remarks.filter(r => r.studentId === studentId);
  };

  const applyLeave = async (data: { studentId: string; fromDate: string; toDate: string; reason: string }) => {
    if (!school || !user) return;
    const student = students.find(s => s.id === data.studentId);
    if (!student) return;
    if (!data.fromDate || !data.toDate || !data.reason.trim()) return;

    const cls = classes.find((c) => c.id === student.classId);
    const assignedTeacherId = (cls?.classTeacherId || "").trim();
    const assignedTeacherName = (cls?.classTeacherName || "").trim();
    const initialStatus: LeaveApplicationStatus = assignedTeacherId ? "pending_teacher" : "pending_admin";

    await addDoc(collection(db, "leaveApplications"), {
      schoolId: school.id,
      studentId: data.studentId,
      classId: student.classId,
      fromDate: data.fromDate,
      toDate: data.toDate,
      reason: data.reason.trim(),
      status: initialStatus,
      assignedTeacherId: assignedTeacherId || "",
      assignedTeacherName: assignedTeacherName || "",
      createdById: user.id,
      createdByName: user.name,
      createdByRole: user.role,
      createdAt: Timestamp.now()
    });
  };

  const teacherReviewLeave = async (leaveId: string, data: { decision: "approve" | "reject"; remark?: string }) => {
    if (!school || !user) return;
    if (user.role !== "teacher") return;
    if (!leaveId) return;

    const leave = leaveApplications.find(l => l.id === leaveId);
    if (!leave) return;
    if (leave.status !== "pending_teacher") return;

    const isAssignedTeacher = (leave.assignedTeacherId || "").trim() === user.id;
    const cls = classes.find((c) => c.id === leave.classId);
    const isClassTeacher = (cls?.classTeacherId || "").trim() === user.id;
    if (!isAssignedTeacher && !isClassTeacher) return;

    const newStatus: LeaveApplicationStatus = data.decision === "approve" ? "pending_admin" : "rejected_by_teacher";

    await updateDoc(doc(db, "leaveApplications", leaveId), {
      status: newStatus,
      teacherId: user.id,
      teacherName: user.name,
      teacherRemark: (data.remark || "").trim(),
      teacherActionAt: Timestamp.now()
    });
  };

  const adminReviewLeave = async (leaveId: string, data: { decision: "approve" | "reject"; remark?: string }) => {
    if (!school || !user) return;
    if (user.role !== "admin") return;
    if (!leaveId) return;

    const leave = leaveApplications.find(l => l.id === leaveId);
    if (!leave) return;
    if (leave.status !== "pending_admin") return;

    const newStatus: LeaveApplicationStatus = data.decision === "approve" ? "approved" : "rejected_by_admin";

    await updateDoc(doc(db, "leaveApplications", leaveId), {
      status: newStatus,
      adminId: user.id,
      adminName: user.name,
      adminRemark: (data.remark || "").trim(),
      adminActionAt: Timestamp.now()
    });
  };

  const sendNotification = async (data: {
    title: string;
    message: string;
    type: "fee" | "general" | "instruction";
    targetType: "student" | "class";
    targetId: string;
    feeAmount?: number;
    dueDate?: string;
    paymentNote?: string;
    audienceScope?: "all" | "selected";
    targetStudentIds?: string[];
    attachmentUrl?: string;
    attachmentType?: AttachmentType;
    audioDurationSec?: number;
  }) => {
    if (!school || !user) return;
    
    const cleanData = Object.fromEntries(Object.entries(data).filter(([_, v]) => v !== undefined));

    await addDoc(collection(db, "notifications"), {
      ...cleanData,
      schoolId: school.id,
      targetType: data.targetType,
      targetId: data.targetId,
      createdById: user.id,
      createdByName: user.name,
      createdByRole: user.role,
      createdAt: Timestamp.now(),
      isRead: false
    });
  };

  const markNotificationsAsRead = async (notificationIds?: string[]) => {
    if (!school || !user) return;
    
    const currentStudent = students.find(s => s.parentId === user?.id);
    if (!currentStudent) return;
    
    // If no specific IDs provided, mark all notifications for this student as read
    const notificationsToMark = notificationIds 
      ? notifications.filter(n => notificationIds.includes(n.id))
      : notifications.filter(n => 
          (n.targetType === "student" && n.targetId === currentStudent.id) ||
          (n.targetType === "class" && n.targetId === currentStudent.classId)
        );
    
    for (const notification of notificationsToMark) {
      if (!notification.isRead) {
        await updateDoc(doc(db, "notifications", notification.id), {
          isRead: true
        });
      }
    }
  };

  const [modal, setModal] = useState<AppContextType["modal"]>(null);

  const showAlert = (title: string, message: string, type: "success" | "error" = "success") => {
    setModal({ title, message, type });
  };

  const showConfirm = (title: string, message: string, onConfirm: () => void) => {
    setModal({ title, message, type: "confirm", onConfirm });
  };

  const hideModal = () => setModal(null);

  return (
    <AppContext.Provider
      value={{
        isLoggedIn,
        userRole,
        user,
        school,
        isFeatureEnabled,
        activeTab,
        navigationHistory,
        setActiveTab: setActiveTabCompat,
        setActiveTabWithHistory,
        handleGoBack,
        studentDetailReturnTab,
        setStudentDetailReturnTab,
        loading,
        circulars,
        timetables,
        exams,
        selectedCircular,
        setSelectedCircular,
        selectedExam,
        setSelectedExam,
        students,
        classes,
        announcements,
        homework,
        homeworkStatus,
        selectedHomework,
        setSelectedHomework,
        attendance,
        diaryEntries,
        usersList,
        skillStats,
        studentDetails,
        remarks,
        leaveApplications,
        notifications,
        selectedStudent,
        setSelectedStudent,
        selectedTeacher,
        setSelectedTeacher,
        login,
        logout,
        addStudent,
        addClass,
        sendAnnouncement,
        assignHomework,
        markAttendance,
        toggleDiaryEntry,
        updateTeacherClasses,
        setClassTeacherForClass,
        setTeacherAsClassTeacher,
        onboardUser,
        updateStudent,
        deleteStudent,
        updateClass,
        deleteClass,
        updateUserProfile,
        deleteUser,
        sendCircular,
        deleteCircular,
        upsertClassTimetable,
        deleteClassTimetable,
        createExam,
        deleteExam,
        sendRemark,
        getStudentRemarks,
        applyLeave,
        teacherReviewLeave,
        adminReviewLeave,
        sendNotification,
        markNotificationsAsRead,
        showAlert,
        showConfirm,
        modal,
        hideModal,
        updateStudentPersonalDetails,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be inside AppProvider");
  return ctx;
}

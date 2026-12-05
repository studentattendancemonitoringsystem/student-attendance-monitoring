# Student Attendance Monitoring System (#2)

## Web app with accounts and cloud database

The website stores each signed-in user's sections, student lists, and attendance in Supabase. Every account starts with the classmates listed in the screenshots in the **BSIT-E** section, added once at first sign-in. Student names display and sort alphabetically by last name. Teachers can create or delete sections, add names one at a time, paste a list, or choose an Excel spreadsheet or Word document (.docx) for name extraction and preview. Lists use Back/Next pages, with a student search to reduce scrolling on phones. Attendance options are **Present**, **Excused**, and **Absent**; excused marks are excluded from the attendance-rate calculation. The daily totals include students not yet marked. Use **Undo** for one mark or **Undo all** for the selected date and section. Supported spreadsheet and text formats include .xlsx, .xls, .csv, and .txt. Each account has its own records; use the same account on other browsers/devices to see those records. Live updates appear on other open sessions. A Quick start guide is included in the app.

1. Create/open a Supabase project.
2. Run the complete `supabase_attendance_schema.sql` in **SQL Editor > New query** in the same Supabase project used by this app. If the app says it cannot find `attendance_settings` in the schema cache, the full schema has not been applied to that project yet; run the SQL, wait for success, then refresh the app.
3. Copy your Project URL and Publishable key into `supabase-config.js`. If you are reusing the same Supabase project as the Small Store app, you can copy those two values from its config file.
4. In **Authentication > URL Configuration**, add your GitHub Pages URL to allowed Redirect URLs.
5. Upload the web files to the root of the GitHub repository and publish with GitHub Pages.
6. Create an account in the app, confirm your email if asked, and use the same account on other devices.

`student_attendance_monitor.py` is a separate command-line Python version. It is not connected to the website's Supabase database.

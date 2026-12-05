"""Student Attendance Monitoring System - simple command-line Python version."""

from datetime import date


def main():
    students = []
    records = {}
    selected_date = date.today().isoformat()
    while True:
        day_record = records.setdefault(selected_date, {})
        print(f"\nSTUDENT ATTENDANCE MONITOR — {selected_date}")
        print("1. Add student  2. Take attendance  3. View attendance summary  4. Change date  5. Remove student  6. Exit")
        choice = input("Choose an option: ").strip()
        if choice == "1":
            name = input("Student name: ").strip()
            if not name:
                print("Student name is required.")
            elif any(student.lower() == name.lower() for student in students):
                print("That student is already on the roster.")
            else:
                students.append(name)
                print("Student added.")
        elif choice == "2":
            if not students:
                print("Add students to the roster first.")
                continue
            for name in students:
                answer = input(f"{name} — Present (P), Absent (A), or keep current (Enter): ").strip().lower()
                if answer in ("p", "present"):
                    day_record[name] = "Present"
                elif answer in ("a", "absent"):
                    day_record[name] = "Absent"
            present = sum(value == "Present" for value in day_record.values())
            absent = sum(value == "Absent" for value in day_record.values())
            print(f"Saved: {present} present, {absent} absent.")
        elif choice == "3":
            if not students:
                print("No students in the roster yet.")
                continue
            print(f"\nTODAY'S RECORD ({selected_date})")
            for name in students:
                print(f"{name}: {day_record.get(name, 'Not marked')}")
            print("\nOVERALL ATTENDANCE")
            for name in students:
                values = [day.get(name) for day in records.values() if day.get(name) in ("Present", "Absent")]
                rate = (sum(value == "Present" for value in values) / len(values) * 100) if values else None
                print(f"{name}: {rate:.0f}% ({sum(value == 'Present' for value in values)}/{len(values)} recorded days)" if rate is not None else f"{name}: no recorded attendance yet")
            if day_record:
                present = sum(value == "Present" for value in day_record.values())
                marked = sum(value in ("Present", "Absent") for value in day_record.values())
                if marked:
                    print(f"Class attendance today: {present / marked * 100:.0f}%")
        elif choice == "4":
            new_date = input("Date (YYYY-MM-DD): ").strip()
            try:
                date.fromisoformat(new_date)
                selected_date = new_date
            except ValueError:
                print("Enter a date in YYYY-MM-DD format.")
        elif choice == "5":
            for number, name in enumerate(students, 1):
                print(f"{number}. {name}")
            try:
                index = int(input("Student number to remove: ")) - 1
                name = students.pop(index)
                for day in records.values():
                    day.pop(name, None)
                print(f"Removed {name} and their attendance records.")
            except (ValueError, IndexError):
                print("That student number is not in the roster.")
        elif choice == "6":
            print("Goodbye!")
            break
        else:
            print("Choose a number from 1 to 6.")


if __name__ == "__main__":
    main()

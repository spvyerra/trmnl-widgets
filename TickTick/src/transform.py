from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
import re

import requests

PROJECTS_URL = "https://api.ticktick.com/open/v1/project"


def run(input):
    trmnl = input.get("trmnl") or {}
    user = trmnl.get("user") or {}
    user_tz_name = user.get("time_zone_iana") or "UTC"
    user_tz = tz_or_utc(user_tz_name)

    settings = ((trmnl.get("plugin_settings") or {}).get("custom_fields_values") or {})
    token = settings.get("api_token") or ""

    tasks = input.get("data")
    if tasks is None:
        tasks = input.get("tasks") or []
    if isinstance(tasks, dict):
        tasks = tasks.get("tasks") or tasks.get("data") or []

    today = datetime.now(user_tz).date()
    tomorrow = today + timedelta(days=1)
    day_after = today + timedelta(days=2)
    buckets = {"overdue": [], "today": [], "tomorrow": [], "day_after": []}
    project_ids = set()

    for task in tasks:
        if not isinstance(task, dict) or task.get("status", 0) != 0:
            continue

        due = parse_dt(task.get("dueDate") or task.get("due_date"))
        if due is None:
            continue

        tz = tz_or_utc(task.get("timeZone") or task.get("time_zone") or user_tz_name)
        local = due.astimezone(tz)
        day = local.date()

        if day < today:
            bucket = "overdue"
        elif day == today:
            bucket = "today"
        elif day == tomorrow:
            bucket = "tomorrow"
        elif day == day_after:
            bucket = "day_after"
        else:
            continue

        project_id = task.get("projectId") or task.get("project_id") or ""
        if project_id:
            project_ids.add(project_id)

        title = task.get("title") or "(No title)"
        all_day = bool(task.get("isAllDay") or task.get("is_all_day"))
        buckets[bucket].append({
            "title": title,
            "project_id": project_id,
            "all_day": all_day,
            "time": "" if all_day else local.strftime("%H:%M"),
            "_sort": sort_key(day, local, tz, all_day, title),
        })

    project_names = fetch_project_names(token) if project_ids else {}

    def finalize(items):
        items.sort(key=lambda task: task["_sort"])
        for task in items:
            task.pop("_sort")
            project_id = task.pop("project_id")
            task["project"] = project_name(project_id, project_names)
        return items

    overdue_items = finalize(buckets["overdue"])
    today_items = finalize(buckets["today"])
    tomorrow_items = finalize(buckets["tomorrow"])
    day_after_items = finalize(buckets["day_after"])

    columns = [
        {
            "title": "Today",
            "date": today.strftime("%a, %b %-d"),
            "tasks": overdue_items + today_items,
            "overdue_count": len(overdue_items),
        },
        {
            "title": "Tomorrow",
            "date": tomorrow.strftime("%a, %b %-d"),
            "tasks": tomorrow_items,
            "overdue_count": 0,
        },
        {
            "title": "Day after",
            "date": day_after.strftime("%a, %b %-d"),
            "tasks": day_after_items,
            "overdue_count": 0,
        },
    ]
    return {
        "columns": columns,
        "task_count": sum(len(column["tasks"]) for column in columns),
    }


def parse_dt(value):
    if not value:
        return None
    value = str(value).strip()
    if value.endswith("Z"):
        value = value[:-1] + "+00:00"
    value = re.sub(r"([+-]\d{2})(\d{2})$", r"\1:\2", value)
    try:
        return datetime.fromisoformat(value)
    except Exception:
        return None


def tz_or_utc(name):
    try:
        return ZoneInfo(name or "UTC")
    except Exception:
        return ZoneInfo("UTC")


def fetch_project_names(token):
    if not token:
        return {}
    try:
        response = requests.get(
            PROJECTS_URL,
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
            timeout=10,
        )
        if response.status_code != 200:
            return {}
        projects = response.json()
        if isinstance(projects, dict):
            projects = projects.get("projects") or projects.get("data") or []
        return {
            project.get("id"): project.get("name")
            for project in projects
            if isinstance(project, dict) and project.get("id")
        }
    except Exception:
        return {}


def project_name(project_id, project_names):
    if not project_id:
        return ""
    name = project_names.get(project_id)
    if name:
        return name
    if project_id.lower().startswith("inbox"):
        return "Inbox"
    return project_id


def sort_key(day, local, tz, all_day, title):
    if all_day:
        stamp = datetime.combine(day, datetime.min.time(), tzinfo=tz).timestamp()
    else:
        stamp = local.timestamp()
    return (stamp, 0 if all_day else 1, title.lower())

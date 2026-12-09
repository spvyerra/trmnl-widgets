import calendar
from datetime import datetime
from zoneinfo import ZoneInfo


def run(input):
    trmnl = input.get("trmnl") or {}
    tz_name = (trmnl.get("user") or {}).get("time_zone_iana") or "UTC"
    try:
        tz = ZoneInfo(tz_name)
    except Exception:
        tz = ZoneInfo("UTC")

    events = []
    for item in input.get("items") or []:
        if item.get("status") == "cancelled":
            continue
        start = item.get("start") or {}
        end = item.get("end") or {}
        summary = item.get("summary") or "(No title)"

        if "dateTime" not in start:
            day = start.get("date") or ""
            events.append({
                "summary": summary,
                "start": "",
                "start_full": day,
                "date_time": day,
                "end": "",
                "end_full": end.get("date") or day,
                "all_day": True,
                "status": item.get("status") or "confirmed",
            })
            continue

        s = parse_dt(start["dateTime"]).astimezone(tz)
        e = parse_dt(end["dateTime"]).astimezone(tz) if end.get("dateTime") else s
        events.append({
            "summary": summary,
            "start": s.strftime("%H:%M"),
            "start_full": s.isoformat(timespec="seconds"),
            "date_time": s.isoformat(timespec="seconds"),
            "end": e.strftime("%H:%M"),
            "end_full": e.isoformat(timespec="seconds"),
            "all_day": False,
            "status": item.get("status") or "confirmed",
        })

    events.sort(key=lambda e: e["date_time"])

    today = datetime.now(tz).date()
    cells = []
    for week in calendar.monthcalendar(today.year, today.month):
        for day in week:
            cells.append({
                "text": "" if day == 0 else str(day),
                "today": day == today.day,
            })

    return {
        "events": events,
        "today": today.isoformat(),
        "month": {"label": today.strftime("%B %Y"), "cells": cells},
    }


def parse_dt(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00"))

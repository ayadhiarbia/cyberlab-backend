import requests
import time

API_URL = "http://127.0.0.1:8000/api/soc/ingest/"

# Simulate a brute force attack from the same IP
events = [
    {"event_type": "ssh_login_failed", "source_ip": "192.168.1.100", "target_asset": "SecureServer", "severity": "HIGH", "payload": "Failed password for admin"},
    {"event_type": "ssh_login_failed", "source_ip": "192.168.1.100", "target_asset": "SecureServer", "severity": "HIGH", "payload": "Failed password for admin"},
    {"event_type": "ssh_login_failed", "source_ip": "192.168.1.100", "target_asset": "SecureServer", "severity": "HIGH", "payload": "Failed password for admin"}
]

print(" Starting Log Ingestion Agent...")
print("Simulating brute force attack from 192.168.1.100...\n")

for i, event in enumerate(events):
    print(f"Sending Event {i+1}/3...")
    response = requests.post(API_URL, json=event)
    
    if response.status_code == 201:
        data = response.json()
        print(f"Event created (ID: {data['event_id']}). Alert created: {data['alert_created']}")
    else:
        print(f"Error: {response.status_code} - {response.text}")
    
    time.sleep(1) # Wait 1 second between events

print("\n Attack simulation complete. Check the KRYPTON SOC Dashboard!")
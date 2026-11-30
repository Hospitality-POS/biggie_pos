import { Modal } from "antd";

// Clock in/out is only allowed within the branch's radius (500 m, checked by
// the API against the branch's map location). These helpers get the
// browser's position and explain, step by step, what to do when it fails.

export interface ClockPosition {
    latitude: number;
    longitude: number;
    accuracy: number;
}

/** A refusal the person can act on, shown as a dialog with steps */
export class ClockLocationError extends Error {
    constructor(
        message: string,
        public steps: string[],
        public title = "Location needed",
        public mapsUrl?: string,
    ) {
        super(message);
    }
}

const BLOCKED_STEPS = [
    "Click the padlock (or settings) icon to the left of the web address.",
    "Set Location to Allow for this site.",
    "Reload the page, then try again.",
];

/** The browser's current position, or a ClockLocationError saying how to fix it */
export const getClockPosition = (): Promise<ClockPosition> =>
    new Promise((resolve, reject) => {
        if (!("geolocation" in navigator)) {
            reject(new ClockLocationError(
                "This browser can't share your location, so you can't clock in from it.",
                ["Use Chrome, Edge, Safari or Firefox, or clock in from the Base One App on your phone."],
            ));
            return;
        }
        navigator.geolocation.getCurrentPosition(
            (pos) => resolve({
                latitude: pos.coords.latitude,
                longitude: pos.coords.longitude,
                accuracy: pos.coords.accuracy,
            }),
            (err) => {
                if (err.code === err.PERMISSION_DENIED) {
                    reject(new ClockLocationError(
                        "Location is blocked for this site. Clocking in needs your location to confirm you're at the branch.",
                        BLOCKED_STEPS,
                        "Allow location to clock in",
                    ));
                } else if (err.code === err.TIMEOUT) {
                    reject(new ClockLocationError(
                        "Finding your location took too long.",
                        ["Check that Location is turned on for this computer or phone.", "Move near a window, then try again."],
                        "Couldn't find your location",
                    ));
                } else {
                    reject(new ClockLocationError(
                        "Your location isn't available right now.",
                        [
                            "Turn on Location services on this device (on Windows: Settings → Privacy & security → Location).",
                            "Make sure Wi-Fi is on — browsers use it to find your position.",
                            "Try again, or clock in from the Base One App on your phone.",
                        ],
                        "Couldn't find your location",
                    ));
                }
            },
            { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
        );
    });

/** Turns the API's geofence refusals (LOCATION_REQUIRED / OUTSIDE_GEOFENCE) into a ClockLocationError */
export const geofenceErrorFrom = (error: any): ClockLocationError | null => {
    const data = error?.response?.data;
    if (data?.code !== "OUTSIDE_GEOFENCE" && data?.code !== "LOCATION_REQUIRED") return null;
    return new ClockLocationError(
        data.message,
        Array.isArray(data.steps) ? data.steps : [],
        data.code === "OUTSIDE_GEOFENCE" ? "You're not at the branch" : "Location needed",
        data.branch?.maps_url,
    );
};

/** Shows what went wrong and the steps to fix it */
export const showClockLocationProblem = (e: ClockLocationError) => {
    Modal.warning({
        title: e.title,
        width: 460,
        okText: "OK",
        content: (
            <div>
                <p style={{ marginBottom: 10 }}>{e.message}</p>
                {e.steps.length > 0 && (
                    <>
                        <div style={{ fontWeight: 600, marginBottom: 4 }}>What to do</div>
                        <ol style={{ paddingLeft: 18, margin: 0 }}>
                            {e.steps.map((s) => <li key={s} style={{ marginBottom: 4 }}>{s}</li>)}
                        </ol>
                    </>
                )}
                {e.mapsUrl && (
                    <a href={e.mapsUrl} target="_blank" rel="noreferrer" style={{ display: "inline-block", marginTop: 10 }}>
                        Open the branch on the map
                    </a>
                )}
            </div>
        ),
    });
};

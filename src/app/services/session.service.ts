import { Injectable } from '@angular/core';
import { HttpBackend, HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { timeout } from 'rxjs/operators';
import { TurnstileService } from './turnstile.service';

//the backend session which is needed to create sign requests ('POST /api/v1/platform/payload').
//A session is issued for a Cloudflare Turnstile token ('POST /api/v1/session'), lasts 30 minutes and covers 20 sign requests.
//It is kept in memory only: never in local storage, session storage or a cookie. After a page reload a new one is obtained.

const SESSION_PATH = '/api/v1/session';
//a session which expires within this time is replaced before the next sign request
const RENEW_BEFORE_EXPIRY_MS = 60000;
//the backend has to answer the session request within this time
const SESSION_REQUEST_TIMEOUT_MS = 10000;
//values of the backend, used if its answer does not contain them
const DEFAULT_EXPIRES_IN_SECONDS = 1800;
const DEFAULT_MAX_PAYLOADS = 20;

@Injectable()
export class SessionService {

    //own client without the interceptors: the session request itself never gets an 'Authorization' header
    private http: HttpClient;

    private sessionId: string = null;
    //milliseconds since 1970
    private expires: number = 0;
    //sign requests the session can still create
    private remainingPayloads: number = 0;
    //the running session request, shared by all sign requests which start at the same time
    private pending: Promise<void> = null;

    constructor(httpBackend: HttpBackend, private turnstile: TurnstileService) {
        this.http = new HttpClient(httpBackend);
    }

    private isUsable(): boolean {
        return this.sessionId != null && this.remainingPayloads > 0 && Date.now() < (this.expires - RENEW_BEFORE_EXPIRY_MS);
    }

    //the session id for one sign request. Obtains a new session first if there is none, if it is about to expire or if it is used up.
    //Never rejects: returns null if no session can be obtained (challenge failed, TURNSTILE_FAILED, VERIFY_UNAVAILABLE, network error)
    async useSession(backendUrl: string): Promise<string> {
        if(!this.isUsable()) {
            if(!this.pending)
                this.pending = this.requestSession(backendUrl).then(() => { this.pending = null; });

            await this.pending;
        }

        if(!this.isUsable())
            return null;

        this.remainingPayloads--;

        return this.sessionId;
    }

    //the backend refused the session: forget it, the next sign request obtains a new one
    dropSession(sessionId: string) {
        if(sessionId != null && sessionId === this.sessionId)
            this.clear();
    }

    private clear() {
        this.sessionId = null;
        this.expires = 0;
        this.remainingPayloads = 0;
    }

    private async requestSession(backendUrl: string): Promise<void> {
        this.clear();

        try {
            const token: string = await this.turnstile.getToken();

            if(!token)
                return;

            const requested: number = Date.now();
            const response: any = await firstValueFrom(this.http.post(backendUrl + SESSION_PATH, { turnstileToken: token }).pipe(timeout(SESSION_REQUEST_TIMEOUT_MS)));

            if(response && response.success === true && typeof response.session === 'string' && response.session.length > 0) {
                const expiresIn: number = Number.isFinite(response.expiresIn) && response.expiresIn > 0 ? response.expiresIn : DEFAULT_EXPIRES_IN_SECONDS;
                const maxPayloads: number = Number.isInteger(response.maxPayloads) && response.maxPayloads > 0 ? response.maxPayloads : DEFAULT_MAX_PAYLOADS;

                this.sessionId = response.session;
                this.expires = requested + (expiresIn * 1000);
                this.remainingPayloads = maxPayloads;
            } else {
                console.warn("Session: unexpected answer of the backend.");
            }
        } catch(err) {
            //401 TURNSTILE_FAILED, 503 VERIFY_UNAVAILABLE, network error or no answer in time: no session
            const code: string = err && err.error && typeof err.error.code === 'string' ? err.error.code : (err && err.status ? "http status " + err.status : "no answer");
            console.warn("Session: no session obtained (" + code + ").");
            this.clear();
        }
    }
}

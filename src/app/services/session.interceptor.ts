import { Injectable, Injector } from '@angular/core';
import { HttpErrorResponse, HttpEvent, HttpHandler, HttpInterceptor, HttpRequest } from '@angular/common/http';
import { Observable, from, throwError } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { SessionService } from './session.service';
import { XummService } from './xumm.service';

//the one place where the backend session is sent: 'Authorization: Bearer <session id>' for the request which creates a sign request.
//No other request gets this header, in particular no request to another host.

const SIGN_REQUEST_PATH = '/api/v1/platform/payload';

//shown by the dialogs if the backend refuses the sign request because there is no (valid) session
export const BROWSER_NOT_VERIFIED_MESSAGE = "Could not verify your browser. Please reload the page and try again.";

@Injectable()
export class SessionInterceptor implements HttpInterceptor {

    //XummService is resolved when it is needed: it depends on the HttpClient which depends on this interceptor
    constructor(private injector: Injector, private session: SessionService) {}

    intercept(request: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
        const backendUrl: string = this.injector.get(XummService).xrplServicesBackendURL;

        //exact match: a host which only starts with the name of the backend is not the backend
        if(request.method !== 'POST' || request.url !== backendUrl + SIGN_REQUEST_PATH)
            return next.handle(request);

        return from(this.session.useSession(backendUrl)).pipe(
            switchMap(sessionId => this.send(request, next, sessionId).pipe(
                catchError(err => {
                    if(!this.isSessionRefusal(err))
                        return throwError(() => err);

                    //no session could be obtained and the backend insists on one
                    if(!sessionId)
                        return throwError(() => this.browserNotVerified(err));

                    //the backend does not accept the session (any more): one new session and one repeat of the request, never more
                    this.session.dropSession(sessionId);

                    return from(this.session.useSession(backendUrl)).pipe(
                        switchMap(newSessionId => {
                            if(!newSessionId)
                                return throwError(() => this.browserNotVerified(err));

                            return this.send(request, next, newSessionId).pipe(
                                catchError(secondErr => {
                                    if(!this.isSessionRefusal(secondErr))
                                        return throwError(() => secondErr);

                                    this.session.dropSession(newSessionId);

                                    return throwError(() => this.browserNotVerified(secondErr));
                                })
                            );
                        })
                    );
                })
            ))
        );
    }

    //without a session the request is sent as it is: the backend serves it as long as it only logs missing sessions
    private send(request: HttpRequest<any>, next: HttpHandler, sessionId: string): Observable<HttpEvent<any>> {
        return next.handle(sessionId ? request.clone({ setHeaders: { Authorization: 'Bearer ' + sessionId } }) : request);
    }

    //401 with the code SESSION_REQUIRED (missing, unknown or expired session) or SESSION_LIMIT (session has created its maximum of sign requests)
    private isSessionRefusal(err: any): boolean {
        return err instanceof HttpErrorResponse && err.status === 401 && err.error != null
                && (err.error.code === 'SESSION_REQUIRED' || err.error.code === 'SESSION_LIMIT');
    }

    //same error with a message for the user (AppService.handleError passes 'error.message' on to the dialogs)
    private browserNotVerified(err: HttpErrorResponse): HttpErrorResponse {
        return new HttpErrorResponse({
            error: { success: false, error: true, code: err.error.code, message: BROWSER_NOT_VERIFIED_MESSAGE },
            headers: err.headers,
            status: err.status,
            statusText: err.statusText,
            url: err.url || undefined
        });
    }
}

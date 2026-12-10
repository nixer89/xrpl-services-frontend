import { Injectable, NgZone } from '@angular/core';
import { environment } from '../../environments/environment';

//Cloudflare Turnstile (https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/).
//The script is loaded and the widget is rendered only when a token is needed (explicit rendering, execution on demand): nothing of it is loaded on a normal page view.
//The widget is rendered with appearance 'interaction-only': it stays hidden unless Cloudflare needs the visitor to interact.

//load the script from exactly this URL (Cloudflare: no proxying / caching of api.js)
const TURNSTILE_SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
//name of the global function the script calls when it is ready (query parameter 'onload')
const TURNSTILE_ONLOAD_CALLBACK = 'onXahauServicesTurnstileLoad';

//the script has to be loaded within this time
const SCRIPT_TIMEOUT_MS = 10000;
//a challenge without interaction has to be solved within this time
const SOLVE_TIMEOUT_MS = 20000;
//time the visitor has to solve an interactive challenge
const INTERACTIVE_TIMEOUT_MS = 120000;

@Injectable()
export class TurnstileService {

    private scriptLoading: Promise<void> = null;
    private widgetCounter: number = 0;
    private warnedMissingSiteKey: boolean = false;

    constructor(private zone: NgZone) {}

    //the site key is public. No key (or the placeholder of environment.prod.ts): Turnstile is not used at all
    private siteKey(): string {
        const key: string = environment.turnstileSiteKey;

        return (typeof key === 'string' && key.trim().length > 0 && !key.startsWith('REPLACE_')) ? key.trim() : null;
    }

    //solves one Turnstile challenge and returns its token (can be used once and is valid for five minutes).
    //Never rejects: returns null if there is no token (no site key, script not loaded, challenge failed or not solved in time)
    async getToken(): Promise<string> {
        const siteKey: string = this.siteKey();

        if(!siteKey) {
            if(!this.warnedMissingSiteKey) {
                this.warnedMissingSiteKey = true;
                console.warn("Turnstile: no site key configured (environment.turnstileSiteKey). Sign requests are sent without a session.");
            }

            return null;
        }

        try {
            await this.loadScript();
        } catch(err) {
            console.warn("Turnstile: script could not be loaded.");
            return null;
        }

        return this.solveChallenge(siteKey);
    }

    private loadScript(): Promise<void> {
        if((window as any).turnstile)
            return Promise.resolve();

        if(!this.scriptLoading) {
            this.scriptLoading = new Promise<void>((resolve, reject) => {
                this.zone.runOutsideAngular(() => {
                    const script: HTMLScriptElement = document.createElement('script');
                    let timer: any = null;

                    const failed = () => {
                        clearTimeout(timer);
                        delete (window as any)[TURNSTILE_ONLOAD_CALLBACK];
                        script.remove();
                        //the next call tries to load it again
                        this.scriptLoading = null;
                        reject(new Error("turnstile script not loaded"));
                    };

                    (window as any)[TURNSTILE_ONLOAD_CALLBACK] = () => {
                        clearTimeout(timer);
                        delete (window as any)[TURNSTILE_ONLOAD_CALLBACK];
                        resolve();
                    };

                    timer = setTimeout(failed, SCRIPT_TIMEOUT_MS);

                    script.src = TURNSTILE_SCRIPT_URL + '&onload=' + TURNSTILE_ONLOAD_CALLBACK;
                    script.defer = true;
                    script.onerror = failed;

                    document.head.appendChild(script);
                });
            });
        }

        return this.scriptLoading;
    }

    //renders one widget, executes it and removes it again when it is done
    private solveChallenge(siteKey: string): Promise<string> {
        return new Promise<string>(resolve => {
            this.zone.runOutsideAngular(() => {
                const turnstile: any = (window as any).turnstile;
                const container: HTMLDivElement = this.createContainer();
                let widgetId: string = null;
                let timer: any = null;
                let done: boolean = false;

                const finish = (token: string, problem?: string) => {
                    if(done)
                        return;

                    done = true;
                    clearTimeout(timer);

                    try {
                        if(widgetId != null)
                            turnstile.remove(widgetId);
                    } catch(err) {
                        //nothing to do: the container is removed anyway
                    }

                    container.remove();

                    if(problem)
                        console.warn("Turnstile: no token (" + problem + ").");

                    this.zone.run(() => resolve(typeof token === 'string' && token.length > 0 ? token : null));
                };

                const waitFor = (milliseconds: number, problem: string) => {
                    clearTimeout(timer);
                    timer = setTimeout(() => finish(null, problem), milliseconds);
                };

                try {
                    widgetId = turnstile.render('#' + container.id, {
                        sitekey: siteKey,
                        //the challenge only runs when turnstile.execute is called
                        execution: 'execute',
                        //hidden unless the visitor has to interact
                        appearance: 'interaction-only',
                        //one attempt: a failed challenge is reported and the next sign request starts a new one
                        retry: 'never',
                        //the token is used right away, no refresh in the background
                        'refresh-expired': 'manual',
                        'response-field': false,
                        callback: (token: string) => finish(token),
                        'error-callback': (errorCode: any) => finish(null, "error " + errorCode),
                        'timeout-callback': () => finish(null, "interactive challenge not solved in time"),
                        'unsupported-callback': () => finish(null, "browser not supported"),
                        'before-interactive-callback': () => waitFor(INTERACTIVE_TIMEOUT_MS, "interactive challenge not solved in time"),
                        'after-interactive-callback': () => waitFor(SOLVE_TIMEOUT_MS, "challenge not solved in time")
                    });

                    waitFor(SOLVE_TIMEOUT_MS, "challenge not solved in time");

                    turnstile.execute('#' + container.id);
                } catch(err) {
                    finish(null, "widget could not be rendered");
                }
            });
        });
    }

    //the element the widget is rendered into. It is empty (and so not visible) unless Cloudflare shows an interactive challenge:
    //then the challenge is shown in the middle of the screen, above the dialog which waits for the sign request (where the visitor is looking at).
    //The dialogs of Angular Material are popovers in the top layer of the browser: they cover every other element, whatever its z-index is.
    //So the container is a popover too. It is opened after the dialog, which puts it above the dialog
    private createContainer(): HTMLDivElement {
        const container: HTMLDivElement = document.createElement('div');

        container.id = 'turnstile-widget-' + (++this.widgetCounter);
        container.style.position = 'fixed';
        container.style.border = 'none';
        container.style.padding = '0';
        container.style.background = 'transparent';
        container.style.overflow = 'visible';

        document.body.appendChild(container);

        let inTopLayer: boolean = false;

        try {
            if(typeof (container as any).showPopover === 'function') {
                container.setAttribute('popover', 'manual');
                (container as any).showPopover();
                //centered by the browser: 'inset: 0' of a popover and this margin
                container.style.margin = 'auto';
                inTopLayer = true;
            }
        } catch(err) {
            container.removeAttribute('popover');
        }

        if(!inTopLayer) {
            //browser without popovers: there the dialogs are no popovers either
            container.style.top = '50%';
            container.style.left = '50%';
            container.style.transform = 'translate(-50%, -50%)';
            container.style.zIndex = '100000';
        }

        return container;
    }
}

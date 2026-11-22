import XCTest
import UIKit
import WebKit
import Security
@testable import App

@MainActor
final class PineVelaAppTests: XCTestCase {
    private final class Receiver: NSObject, WKScriptMessageHandler {
        var receive: ((WKScriptMessage) -> Void)?
        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) { receive?(message) }
    }
    private final class Document: NSObject, WKURLSchemeHandler {
        func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
            let html = """
            <!doctype html><html><body><script>
            window.addEventListener('message', event => window.webkit.messageHandlers.probe.postMessage({origin:event.origin}));
            window.webkit.messageHandlers.bridge.postMessage({type:'message',pluginId:'SystemBars',methodName:'main'});
            window.webkit.messageHandlers.bridge.postMessage({type:'message',pluginId:'PushNotifications',methodName:'permissions'});
            window.webkit.messageHandlers.bridge.postMessage({type:'message',pluginId:'CapacitorHttp',methodName:'forbidden'});
            window.postMessage('origin-check','*');
            </script><iframe srcdoc="<script>window.webkit.messageHandlers.bridge.postMessage({type:'message',pluginId:'PineVelaTransport',methodName:'frame'});window.webkit.messageHandlers.bridge.postMessage({type:'message',pluginId:'PushNotifications',methodName:'iframePush'});window.webkit.messageHandlers.probe.postMessage({frame:true});</script>"></iframe></body></html>
            """
            task.didReceive(URLResponse(url: task.request.url!, mimeType: "text/html", expectedContentLength: -1, textEncodingName: "utf-8"))
            task.didReceive(Data(html.utf8)); task.didFinish()
        }
        func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
    }
    private func evaluate(_ script: String, in webView: WKWebView) async throws -> Any? {
        // Use the Objective-C callback API. Refined Swift WebKit APIs pull in
        // the misplaced libswiftWebKit overlay on the iOS 18.5 Simulator.
        // https://bugs.webkit.org/show_bug.cgi?id=293831
        try await withCheckedThrowingContinuation { continuation in
            webView.evaluateJavaScript(script) { value, error in
                if let error = error { continuation.resume(throwing: error) }
                else { continuation.resume(returning: value) }
            }
        }
    }

    private func waitFor(_ condition: String, in webView: WKWebView, label: String) async throws {
        for _ in 0..<120 {
            if (try? await evaluate("Boolean(\(condition))", in: webView)) as? Bool == true { return }
            try await Task.sleep(nanoseconds: 250_000_000)
        }
        throw NSError(domain: "PineVelaReadOnlyUIFixture", code: 1,
                      userInfo: [NSLocalizedDescriptionKey: label])
    }

    /// Exercise the bundled React UI and NativeFetch adapter, with every API
    /// reply owned by this test. The fixture never forwards an API request or
    /// enables APNs. It is not evidence of a live role or database permission.
    private func withReadOnlyPortalFixture(role: String = "student", maintenance: Bool = false,
                                           check: (WKWebView) async throws -> Void) async throws {
        let originalWindow = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { scene in
            (scene as? UIWindowScene)?.windows.first(where: { $0.isKeyWindow })
        }.first)
        let originalController = try XCTUnwrap(originalWindow.rootViewController as? PineVelaViewController)
        let originalWebView = try XCTUnwrap(originalController.webView)
        try await waitFor("document.querySelector('[data-native-welcome]')", in: originalWebView, label: "The original app must reach welcome before fixture isolation")
        // A separate real app window isolates the mocked document. Capacitor
        // also installs per-bridge runtime state which cannot be restored by
        // removing and re-adding a snapshot of WKUserScripts.
        let scene = try XCTUnwrap(originalWindow.windowScene)
        let fixtureWindow = UIWindow(windowScene: scene)
        fixtureWindow.frame = originalWindow.frame
        let controller = try XCTUnwrap(UIStoryboard(name: "Main", bundle: Bundle.main).instantiateInitialViewController() as? PineVelaViewController)
        fixtureWindow.rootViewController = controller
        controller.loadViewIfNeeded()
        fixtureWindow.makeKeyAndVisible()
        defer {
            fixtureWindow.isHidden = true
            fixtureWindow.rootViewController = nil
            originalWindow.makeKeyAndVisible()
        }
        let webView = try XCTUnwrap(controller.webView)
        try await waitFor("document.querySelector('[data-native-welcome]')", in: webView, label: "The isolated app window must finish native startup")
        var fixtureURL = try XCTUnwrap(URLComponents(url: try XCTUnwrap(webView.url), resolvingAgainstBaseURL: false))
        // A different query forces a new document and WKUserScript injection.
        fixtureURL.query = "pv_read_only_fixture=" + UUID().uuidString
        fixtureURL.fragment = role == "admin" ? "/admin/dashboard" : "/student/dashboard"
        let fixture = #"""
        (() => {
          const role='\#(role)';
          const legal={accepted:true,document:{version:'2026-11-05',href:'/legal/terms-2026-11-05.html',privacyHref:'/privacy.html'}};
          const user={id:'dfe3e6de-e903-4db9-8ede-b8e22bd45a62',role,name:'iOS fixture resident',email:'ios-fixture@pinevela.invalid',isVerified:true,hasCustomerServiceAccess:false,legal,
            hostelName:'iOS fixture residence',blockName:'Pine fixture wing',roomNumber:'217',roomKey:'PVTEST91'};
          const room={id:'a01d7040-f76d-46e4-9dde-b465003a9974',roomKey:user.roomKey,hostelName:user.hostelName,blockName:user.blockName,roomNumber:user.roomNumber,assignedStudentName:user.name,assignedStudentEmail:user.email,managerName:'Fixture manager'};
          const state=window.__pinevelaIOSFixture={maintenanceMode:\#(maintenance ? "true" : "false"),requests:[],writes:[],errors:[]};
          window.addEventListener('error',()=>state.errors.push('Uncaught UI error'));
          window.addEventListener('unhandledrejection',()=>state.errors.push('Unhandled UI rejection'));
          const json=(value,status=200)=>({status,headers:{'Content-Type':'application/json'},bodyBase64:btoa(unescape(encodeURIComponent(JSON.stringify(value))))});
          const request=options=>{
            const path=new URL(options.path,'https://fixture.invalid').pathname;
            state.requests.push(path);
            if(!['GET','HEAD'].includes(options.method)){state.writes.push(path);return json({error:'Read-only test fixture'},405);}
            const values={
              '/api/auth/me':user,'/api/legal/status':legal,'/api/auth/appearance':{theme:'light'},
              '/api/settings':{maintenanceMode:state.maintenanceMode,registrationFee:17.25,commission:4.5,semesterFee:280,subscriptionPrices:{default:37.5,star:65,pro:120},announcement:'Fixture administrator announcement',contactDetails:{linkedinUrl:'https://www.linkedin.com/company/pinevela-ios-fixture',whatsappNumber:'',facebookUrl:'',tiktokUrl:''}},
              '/api/auth/account-access':{restrictions:[]},'/api/auth/maintenance-notice':{serverTime:new Date().toISOString(),notice:null},
              '/api/student/my-profile':{user,rooms:[room],roomKeyDetails:room},'/api/student/my-rooms':{rooms:[room]},
              '/api/users/my-registered-accounts':{managerAccount:null,residentAccount:null,merchantAccount:null},
              '/api/admin/dashboard-directories':{residences:[],managerRestrictions:[],boardRequests:[],activities:[],digitalMarketApps:[],digitalMarketStores:[],paymentRecords:[],allUsersData:{totalUsers:0,breakdown:{},users:[]}},
              '/api/admin/settings/pricing':{mainId:user.id,members:[{id:user.id,slot:1,name:'Fixture admin',active:true,settingsKeyEnrolled:true},{id:'c99c18d3-b9db-48b3-9896-ddc571b24d38',slot:2,active:true,settingsKeyEnrolled:true},{id:'47523df8-1323-449d-8348-10d6d2dd37e2',slot:3,active:true,settingsKeyEnrolled:true}],pricingProposals:[],capabilities:{receivingAccount:true,pricing:true,contacts:true,announcements:true,portalSettings:true}}
            };
            if(Object.hasOwn(values,path))return json(values[path]);
            const lists=['/api/notifications','/api/auth/enrollments','/api/admin-messages/pending','/api/issue-reports','/api/hostels','/api/staff','/api/manager-verifications','/api/verification-teams','/api/admin/verification-inspections','/api/board-requests','/api/activities'];
            return lists.includes(path)?json([]):json({},404);
          };
          const hooked=new WeakSet();let capacitor=window.Capacitor;
          const hook=cap=>{
            if(!cap||hooked.has(cap))return cap;hooked.add(cap);
            let nativePromise=cap.nativePromise,nativeCallback=cap.nativeCallback;
            const promise=async(plugin,method,options={})=>{
              if(plugin==='PineVelaTransport'){
                if(method==='request')return request(options);
                if(method==='pushInstallation')return {installation:null,environment:'development'};
                if(['resumeAuth','getStatus','cancel','removeListener'].includes(method))return {pending:false};
                throw Error('Read-only fixture denied native transport action');
              }
              if(plugin==='PineVelaAppearance'||plugin==='SystemBars')return nativePromise.call(cap,plugin,method,options);
              if(plugin==='PushNotifications'&&method==='checkPermissions')return {receive:'prompt'};
              if(plugin==='PushNotifications'&&method==='removeListener')return {};
              throw Error('Read-only fixture denied native action');
            };
            Object.defineProperty(cap,'nativePromise',{configurable:true,get:()=>promise,set:value=>{nativePromise=value;}});
            Object.defineProperty(cap,'nativeCallback',{configurable:true,get:()=>(plugin,method,options,callback)=>{
              if(['PineVelaTransport','PushNotifications'].includes(plugin)&&method==='addListener')return 'ios-read-only-fixture';
              if(plugin==='PineVelaAppearance'||plugin==='SystemBars')return nativeCallback.call(cap,plugin,method,options,callback);
              throw Error('Read-only fixture denied native callback');
            },set:value=>{nativeCallback=value;}});
            return cap;
          };
          capacitor=hook(capacitor);
          Object.defineProperty(window,'Capacitor',{configurable:true,get:()=>capacitor,set:value=>{capacitor=hook(value);}});
        })()
        """#
        webView.configuration.userContentController.addUserScript(WKUserScript(source: fixture, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        webView.load(URLRequest(url: try XCTUnwrap(fixtureURL.url)))
        do {
            try await waitFor("window.__pinevelaIOSFixture?.requests.includes('/api/settings') && document.querySelector('[data-dashboard-shell]')", in: webView, label: "Read-only fixture portal did not load")
            try await check(webView)
            let writes = try await evaluate("window.__pinevelaIOSFixture.writes", in: webView) as? [String]
            XCTAssertEqual(writes, [], "Opening, navigating and cancelling must not submit data")
            let errors = try await evaluate("window.__pinevelaIOSFixture.errors", in: webView) as? [String]
            XCTAssertEqual(errors, [], "The bundled portal must have no uncaught fixture UI errors")
        } catch {
            let state = try? await evaluate("({fixture:!!window.__pinevelaIOSFixture,requests:window.__pinevelaIOSFixture?.requests || [],errors:window.__pinevelaIOSFixture?.errors || [],recovery:document.getElementById('root')?.getAttribute('role')==='alert',nativePromise:typeof window.Capacitor?.nativePromise})", in: webView)
            print("Read-only fixture diagnostic: \(String(describing: state))")
            throw error
        }
    }

    func testAuthPortraitRemainsVisibleThroughGlassInBothThemes() async throws {
        let controller = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { scene in
            (scene as? UIWindowScene)?.windows.first(where: { $0.isKeyWindow })?.rootViewController as? PineVelaViewController
        }.first)
        let webView = try XCTUnwrap(controller.webView)
        try await waitFor("document.querySelector('[data-native-welcome]')", in: webView, label: "Auth glass starts in the actual bundled app")
        let originalURL = try XCTUnwrap(webView.url)
        defer { webView.load(URLRequest(url: originalURL)) }
        for theme in ["light", "dark"] {
            for mode in ["login", "register"] {
                _ = try await evaluate("location.hash='/login';true", in: webView)
                try await waitFor("document.querySelector('[data-native-welcome]')", in: webView, label: "Each auth scene starts from welcome")
                _ = try await evaluate("location.hash='/login?mode=\(mode)';true", in: webView)
                try await waitFor("document.querySelector('.login-auth-card[data-active-tab=\(mode)]') && document.querySelector('.mobile-login-photo img')?.naturalWidth>0", in: webView, label: "Auth form and portrait must load for \(theme)/\(mode)")
                _ = try await evaluate("document.documentElement.dataset.theme='\(theme)';true", in: webView)
                let state = try await evaluate(#"""
                (()=>{
                  const c=document.querySelector('.login-auth-card'),s=getComputedStyle(c);
                  const layers=[...s.backgroundImage.matchAll(/rgba\(\s*([\d.]+),\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)\)/g)].map(m=>m.slice(1).map(Number));
                  return {ios:document.documentElement.dataset.nativePlatform==='ios',
                    tinted:layers.length===2&&layers.every(v=>v[3]>=.5&&v[3]<=.75),
                    blur:parseFloat((s.backdropFilter||s.webkitBackdropFilter).match(/blur\(([\d.]+)/)?.[1]||'0'),
                    overflow:document.documentElement.scrollWidth>innerWidth};
                })()
                """#, in: webView) as? [String: Any]
                XCTAssertEqual(state?["ios"] as? Bool, true)
                XCTAssertEqual(state?["tinted"] as? Bool, true, "Both forms retain moderate tint while exposing the portrait")
                let blur = try XCTUnwrap(state?["blur"] as? Double)
                XCTAssertGreaterThan(blur, 0)
                XCTAssertLessThanOrEqual(blur, 6, "The iOS form must not reinstate the heavy chrome blur")
                XCTAssertEqual(state?["overflow"] as? Bool, false)
            }
        }
        for attribute in ["nativeTransparency", "nativeContrast"] {
            let value = attribute == "nativeTransparency" ? "reduced" : "increased"
            let solid = try await evaluate("(()=>{document.documentElement.dataset['\(attribute)']='\(value)';const s=getComputedStyle(document.querySelector('.login-auth-card'));const ok=s.backgroundImage==='none'&&s.backgroundColor.startsWith('rgb(')&&(s.backdropFilter||s.webkitBackdropFilter)==='none';delete document.documentElement.dataset['\(attribute)'];return ok;})()", in: webView) as? Bool
            XCTAssertEqual(solid, true, "Native accessibility preferences retain the opaque fallback")
        }
    }

    func testContactLinksUseNativeHandoffWithoutReplacingTheBundledApp() async throws {
        let controller = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { scene in
            (scene as? UIWindowScene)?.windows.first(where: { $0.isKeyWindow })?.rootViewController as? PineVelaViewController
        }.first)
        let webView = try XCTUnwrap(controller.webView)
        try await waitFor("document.querySelector('[data-native-welcome]')", in: webView, label: "Contact test must start in the actual bundled app")
        let install = #"""
        (()=>{
          const cap=window.Capacitor;
          const state=window.__pinevelaContactFixture={calls:[],alerts:[],prevented:[],promise:cap.nativePromise,alert:window.alert,fail:false};
          cap.nativePromise=function(plugin,method,options){
            if(plugin==='PineVelaTransport'&&method==='openExternal'){
              state.calls.push(options.url);
              return state.fail?Promise.reject(Error('Synthetic missing app')):Promise.resolve({});
            }
            return state.promise.call(this,plugin,method,options);
          };
          window.alert=message=>state.alerts.push(message);
          state.click=href=>{
            const a=document.createElement('a');a.href=href;document.body.append(a);
            const e=new MouseEvent('click',{bubbles:true,cancelable:true});a.dispatchEvent(e);a.remove();state.prevented.push(e.defaultPrevented);
          };
          for(const href of ['mailto:pinevela@pinevela.app','tel:+233241234567','https://pinevela.app/privacy.html','javascript:window.__contactUnexpected=true','data:text/html,test','http://pinevela.app/','https://[invalid'])state.click(href);
          window.open('tel:0241234567');
          return true;
        })()
        """#
        let restore = "(()=>{const s=window.__pinevelaContactFixture;if(s){window.Capacitor.nativePromise=s.promise;window.alert=s.alert;delete window.__pinevelaContactFixture;}return true;})()"
        do {
            _ = try await evaluate(install, in: webView)
            try await waitFor("window.__pinevelaContactFixture.calls.length===4", in: webView, label: "Email, phone, HTTPS and window.open must reach the native handoff")
            let calls = try await evaluate("window.__pinevelaContactFixture.calls", in: webView) as? [String]
            XCTAssertEqual(Set(calls ?? []), Set(["mailto:pinevela@pinevela.app", "tel:+233241234567", "https://pinevela.app/privacy.html", "tel:0241234567"]))
            let prevented = try await evaluate("window.__pinevelaContactFixture.prevented.every(Boolean)", in: webView) as? Bool
            XCTAssertEqual(prevented, true, "External links must not navigate inside the privileged WebView")
            let unexpected = try await evaluate("window.__contactUnexpected===true", in: webView) as? Bool
            XCTAssertEqual(unexpected, false)
            _ = try await evaluate("window.__pinevelaContactFixture.fail=true;window.__pinevelaContactFixture.click('mailto:pinevela@pinevela.app');true", in: webView)
            try await waitFor("window.__pinevelaContactFixture.alerts.length===1", in: webView, label: "Missing handler feedback must not silently swallow a contact action")
            let preserved = try await evaluate("location.protocol==='capacitor:' && !!document.querySelector('[data-native-welcome]')", in: webView) as? Bool
            XCTAssertEqual(preserved, true, "The app remains available after contact handoff or failure")
        } catch {
            _ = try? await evaluate(restore, in: webView)
            throw error
        }
        _ = try await evaluate(restore, in: webView)
    }

    func testDarkSupportGlassAndResidentScrollClearanceWithReadOnlyFixtures() async throws {
        try await withReadOnlyPortalFixture { webView in
            try await self.waitFor("document.documentElement.dataset.mobileNavigation==='true' && document.querySelector('[data-dashboard-shell] > main') && !!document.querySelector('.pv-nav-glass')?.style.clipPath", in: webView, label: "Resident navigation must finish measuring")
            let navigationGlass = try await self.evaluate(#"""
            (()=>{
              const n=document.querySelector('nav[data-curved-navigation]'),g=n.querySelector('.pv-nav-glass'),s=n.querySelector('.pv-nav-surface');
              const previous=document.documentElement.dataset.theme;let ok=true;
              for(const theme of ['light','dark']){
                document.documentElement.dataset.theme=theme;
                const p=getComputedStyle(n),b=getComputedStyle(g),fill=getComputedStyle(s.querySelector('path')).fill;
                ok&&=fill===(theme==='light'?'rgba(255, 255, 255, 0.8)':'rgba(0, 29, 61, 0.82)') && (b.backdropFilter||b.webkitBackdropFilter).includes('blur(10px)') && b.clipPath!=='none' && b.pointerEvents==='none' && p.backgroundColor==='rgba(0, 0, 0, 0)' && Math.abs(g.getBoundingClientRect().width-s.getBoundingClientRect().width)<1;
              }
              document.documentElement.dataset.theme=previous;return ok;
            })()
            """#, in: webView) as? Bool
            XCTAssertEqual(navigationGlass, true, "The actual iOS bar keeps tinted glass inside its curved silhouette")
            let resident = try await self.evaluate(#"""
            (()=>{
              const m=document.querySelector('[data-dashboard-shell] > main'),n=document.querySelector('[data-portal-navigation=mobile]');
              const probe=document.createElement('button');probe.id='ios-scroll-clearance-fixture';probe.textContent='Read-only reachability fixture';probe.style.cssText='height:44px;flex-shrink:0';m.append(probe);
              m.scrollTo({top:m.scrollHeight,behavior:'instant'});
              const a=m.getBoundingClientRect(),b=n.getBoundingClientRect();return {noGap:a.bottom>=b.top};
            })()
            """#, in: webView) as? [String: Any]
            XCTAssertEqual(resident?["noGap"] as? Bool, true, "A second navigation margin must not leave a blank strip")
            try await self.waitFor("(()=>{const b=document.getElementById('ios-scroll-clearance-fixture'),r=b.getBoundingClientRect(),n=document.querySelector('[data-portal-navigation=mobile]').getBoundingClientRect();return r.bottom<=n.top-10 && document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===b;})()", in: webView, label: "Final resident action must scroll above navigation without an intercepting overlay")
            for route in ["/help?from=/resident/dashboard", "/faq?from=/resident/dashboard"] {
                _ = try await self.evaluate("location.hash=\"\(route)\";true", in: webView)
                try await self.waitFor("document.querySelector('[data-support-header]') && document.querySelector('#support-main')", in: webView, label: "Support route must mount inside the real iOS app")
                _ = try await self.evaluate("document.documentElement.dataset.theme='dark';true", in: webView)
                let glass = try await self.evaluate(#"""
                (()=>{
                  const h=document.querySelector('[data-support-header]'),m=document.querySelector('#support-main'),p=document.createElement('div');p.style.height='1600px';m.append(p);
                  window.scrollTo({top:400,behavior:'instant'});document.querySelector('.support-surface').scrollTop=400;
                  const c=document.createElement('canvas');c.width=c.height=1;const x=c.getContext('2d');x.fillStyle=getComputedStyle(h).backgroundColor;x.fillRect(0,0,1,1);
                  return document.documentElement.dataset.theme==='dark' && x.getImageData(0,0,1,1).data[3]>=190 && x.getImageData(0,0,1,1).data[3]<=230 && (getComputedStyle(h).backdropFilter||getComputedStyle(h).webkitBackdropFilter).includes('blur(10px)') && getComputedStyle(h).opacity==='1' && Math.abs(h.getBoundingClientRect().top)<2;
                })()
                """#, in: webView) as? Bool
                XCTAssertEqual(glass, true, "Scrolled support glass keeps its readable tint, blur and pinned header")
                _ = try await self.evaluate("document.documentElement.dataset.theme='light';true", in: webView)
            }
        }
    }

    func testResidentRoomAndMaintenanceNavigationWithReadOnlyFixtures() async throws {
        try await withReadOnlyPortalFixture { webView in
            try await self.waitFor("document.querySelector('main')?.textContent.includes('Pine fixture wing')", in: webView, label: "Assigned room details must load")
            let keyVisible = try await self.evaluate("document.querySelector('main').textContent.includes('PVTEST91')", in: webView) as? Bool
            XCTAssertEqual(keyVisible, false, "The room key starts masked")
            _ = try await self.evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Open Maintenance Desk').click();true", in: webView)
            try await self.waitFor("document.querySelector('[data-portal-navigation=mobile] [data-navigation-id=complaints]')?.getAttribute('aria-current')==='page'", in: webView, label: "Room maintenance link must select Complaints")
            _ = try await self.evaluate("document.querySelector('[data-mobile-central-action]').click();true", in: webView)
            try await self.waitFor("document.querySelector('dialog[aria-label=\"Resident quick actions\"]')?.open", in: webView, label: "Room actions must open")
            _ = try await self.evaluate("document.querySelector('button[aria-label=\"Report maintenance\"]').click();true", in: webView)
            try await self.waitFor("document.querySelector('dialog[aria-label=\"File Maintenance Complaint\"]')?.open", in: webView, label: "The maintenance form must open")
            let titlePresent = try await self.evaluate("!!document.querySelector('input[aria-label=\"Complaint Title\"]')", in: webView) as? Bool
            XCTAssertEqual(titlePresent, true)
            _ = try await self.evaluate("[...document.querySelectorAll('dialog button')].find(b=>b.textContent.trim()==='Cancel').click();true", in: webView)
            try await self.waitFor("!document.querySelector('dialog[open]')", in: webView, label: "Cancel must dismiss the report without submitting")
            _ = try await self.evaluate("document.querySelector('[data-portal-navigation=mobile] [data-navigation-id=room]').click();true", in: webView)
            try await self.waitFor("document.querySelector('main')?.textContent.includes('Pine fixture wing') && document.querySelector('[data-navigation-id=room][aria-current=page]')", in: webView, label: "My Room must remain available after cancelling")
        }
    }

    func testPlatformMaintenanceSettingsRefreshInsideBundledIOSApp() async throws {
        try await withReadOnlyPortalFixture { webView in
            let initialValue = try await self.evaluate("window.__pinevelaIOSFixture.requests.filter(p=>p==='/api/settings').length", in: webView) as? Int
            let initialReads = try XCTUnwrap(initialValue)
            _ = try await self.evaluate("window.__pinevelaIOSFixture.maintenanceMode=true;document.dispatchEvent(new Event('visibilitychange'));true", in: webView)
            try await self.waitFor("document.querySelector('main h1')?.textContent==='PineVela is undergoing maintenance'", in: webView, label: "Refreshed admin maintenance mode must block the resident portal")
            let blockedValue = try await self.evaluate("window.__pinevelaIOSFixture.requests.filter(p=>p==='/api/settings').length", in: webView) as? Int
            let blockedReads = try XCTUnwrap(blockedValue)
            XCTAssertGreaterThan(blockedReads, initialReads, "Returning to the foreground must refetch live settings")
            let dashboardVisible = try await self.evaluate("!!document.querySelector('[data-dashboard-shell]')", in: webView) as? Bool
            XCTAssertEqual(dashboardVisible, false)
            _ = try await self.evaluate("window.__pinevelaIOSFixture.maintenanceMode=false;document.dispatchEvent(new Event('visibilitychange'));true", in: webView)
            try await self.waitFor("document.querySelector('main')?.textContent.includes('Pine fixture wing') && document.querySelector('[data-dashboard-shell]')", in: webView, label: "Ending maintenance must restore the resident portal after refresh")
        }
    }

    func testAdministratorSettingsRemainAvailableDuringMaintenanceFixture() async throws {
        try await withReadOnlyPortalFixture(role: "admin", maintenance: true) { webView in
            try await self.waitFor("document.querySelector('.admin-dashboard') && window.__pinevelaIOSFixture.requests.includes('/api/admin/dashboard-directories')", in: webView, label: "The administrator recovery portal must remain accessible")
            let blocked = try await self.evaluate("document.querySelector('main h1')?.textContent==='PineVela is undergoing maintenance'", in: webView) as? Bool
            XCTAssertEqual(blocked, false)
            _ = try await self.evaluate("document.querySelector('[data-portal-navigation=mobile] [data-navigation-id=more]').click();true", in: webView)
            try await self.waitFor("document.querySelector('dialog[open] [data-navigation-id=settings]')", in: webView, label: "More navigation must expose administrator settings")
            _ = try await self.evaluate("document.querySelector('dialog[open] [data-navigation-id=settings]').click();true", in: webView)
            try await self.waitFor("document.querySelector('section[aria-label=\"Administrator settings\"]') && document.querySelector('input[aria-label=\"New marketplace registration fee (GHS)\"]')?.value==='17.25'", in: webView, label: "Administrator settings must receive the shared pricing data")
            let prices = try await self.evaluate("[...document.querySelectorAll('form[aria-label=\"Propose marketplace pricing\"] input[type=number]')].map(e=>e.value)", in: webView) as? [String]
            XCTAssertEqual(prices, ["17.25", "4.5", "280", "37.5", "65", "120"])
            let settings = try await self.evaluate(#"""
            (()=>({maintenance:document.querySelector('input[aria-label="Platform Maintenance Mode"]').checked,
              announcement:document.querySelector('form[aria-label="Platform settings"] textarea').value,
              contact:document.querySelector('form[aria-label="Public contact details"] input[type=url]').value,
              saveRequiresKey:[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Save Admin Settings').disabled}))()
            """#, in: webView) as? [String: Any]
            XCTAssertEqual(settings?["maintenance"] as? Bool, true)
            XCTAssertEqual(settings?["announcement"] as? String, "Fixture administrator announcement")
            XCTAssertEqual(settings?["contact"] as? String, "https://www.linkedin.com/company/pinevela-ios-fixture")
            XCTAssertEqual(settings?["saveRequiresKey"] as? Bool, true)
        }
    }

    func testDefaultKeychainAccessOnTheActualSimulator() throws {
        // A fresh synthetic item exercises real simulator entitlements, which
        // the Foundation tests' in-memory vault deliberately does not replace.
        let identity: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "app.pinevela.mobile.tests." + UUID().uuidString,
            kSecAttrAccount as String: "synthetic-keychain-check",
            kSecAttrSynchronizable as String: false
        ]
        let value = Data("simulator-check".utf8)
        var creation = identity
        creation[kSecValueData as String] = value
        creation[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        let added = SecItemAdd(creation as CFDictionary, nil)
        defer { SecItemDelete(identity as CFDictionary) }
        XCTAssertEqual(added, errSecSuccess, "Default Keychain write OSStatus: \(added)")
        guard added == errSecSuccess else { return }
        var query = identity
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var read: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &read)
        XCTAssertEqual(status, errSecSuccess, "Default Keychain read OSStatus: \(status)")
        XCTAssertEqual(read as? Data, value)
    }

    func testBundledAppReachesWelcomeWithNativeMaterial() async throws {
        let controller = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { scene in
            (scene as? UIWindowScene)?.windows.first(where: { $0.isKeyWindow })?.rootViewController as? PineVelaViewController
        }.first)
        let webView = try XCTUnwrap(controller.webView)
        controller.view.layoutIfNeeded()
        let frame = webView.convert(webView.bounds, to: controller.view)
        let safe = controller.view.safeAreaLayoutGuide.layoutFrame
        XCTAssertGreaterThanOrEqual(frame.minY, safe.minY - 1, "Header content must remain below the status bar")
        XCTAssertLessThanOrEqual(frame.maxY, safe.maxY + 1, "Footer content must remain above the home indicator")
        XCTAssertGreaterThanOrEqual(frame.minX, safe.minX - 1)
        XCTAssertLessThanOrEqual(frame.maxX, safe.maxX + 1)
        let script = """
        (() => ({
          welcome: !!document.querySelector('[data-native-welcome]'),
          material: document.documentElement.dataset.nativeWelcomeMaterial || 'web',
          recovery: document.getElementById('root')?.getAttribute('role') === 'alert',
          width: innerWidth, height: innerHeight
        }))()
        """
        var state = [String: Any]()
        for _ in 0..<120 {
            if let value = try? await evaluate(script, in: webView), let snapshot = value as? [String: Any] { state = snapshot }
            if state["welcome"] as? Bool == true && state["material"] as? String != "web" { break }
            if state["recovery"] as? Bool == true { break }
            try await Task.sleep(nanoseconds: 250_000_000)
        }
        if state["welcome"] as? Bool != true {
            XCTFail("Bundled welcome was unavailable. State: \(state)")
            return
        }
        let mode = state["material"] as? String
        XCTAssertNotEqual(mode, "web", "Material handover state: \(state), WebView: \(webView.bounds), insets: \(webView.scrollView.adjustedContentInset)")
        XCTAssertEqual(mode, controller.welcomeMaterial?.mode)
        if UIAccessibility.isReduceTransparencyEnabled || UIAccessibility.isDarkerSystemColorsEnabled { XCTAssertEqual(mode, "solid") }
        else if #available(iOS 26.0, *) { XCTAssertEqual(mode, "liquid-glass") }
        else { XCTAssertEqual(mode, "blur") }
    }

    func testWelcomePreferenceSurvivesAnEphemeralWebViewReload() async throws {
        let privacyURL = try XCTUnwrap(Bundle.main.url(forResource: "PrivacyInfo", withExtension: "xcprivacy"))
        let privacy = try XCTUnwrap(try PropertyListSerialization.propertyList(from: Data(contentsOf: privacyURL), format: nil) as? [String: Any])
        let reasons = try XCTUnwrap(privacy["NSPrivacyAccessedAPITypes"] as? [[String: Any]])
        XCTAssertTrue(reasons.contains { ($0["NSPrivacyAccessedAPIType"] as? String) == "NSPrivacyAccessedAPICategoryUserDefaults" && ($0["NSPrivacyAccessedAPITypeReasons"] as? [String]) == ["CA92.1"] })
        let preferenceKey = "pinevela.presentation.welcome.v1"
        let original = UserDefaults.standard.object(forKey: preferenceKey)
        defer {
            if let original = original { UserDefaults.standard.set(original, forKey: preferenceKey) }
            else { UserDefaults.standard.removeObject(forKey: preferenceKey) }
        }
        let account = UUID().uuidString.lowercased(), other = UUID().uuidString.lowercased()
        let controller = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { scene in
            (scene as? UIWindowScene)?.windows.first(where: { $0.isKeyWindow })?.rootViewController as? PineVelaViewController
        }.first)
        let webView = try XCTUnwrap(controller.webView)
        for _ in 0..<100 {
            if (try? await evaluate("!!window.Capacitor?.Plugins?.PineVelaAppearance", in: webView)) as? Bool == true { break }
            try await Task.sleep(nanoseconds: 250_000_000)
        }
        let saved = expectation(description: "Welcome preference saved through the real native bridge")
        let probe = Receiver()
        probe.receive = { message in
            let result = message.body as? [String: Bool] ?? [:]
            XCTAssertEqual(result["firstUnseen"], true)
            XCTAssertEqual(result["saved"], true)
            XCTAssertEqual(result["otherUnseen"], true)
            XCTAssertEqual(result["invalidRejected"], true)
            saved.fulfill()
        }
        webView.configuration.userContentController.add(probe, name: "welcomeProbe")
        defer { webView.configuration.userContentController.removeScriptMessageHandler(forName: "welcomeProbe") }
        _ = try await evaluate("""
        (() => {
          window.__welcomeDocumentProbe = true;
          (async () => {
            const api=window.Capacitor.Plugins.PineVelaAppearance;
            const first=await api.getWelcomeSeen({accountId:'\(account)'});
            await api.setWelcomeSeen({accountId:'\(account)'});
            const saved=await api.getWelcomeSeen({accountId:'\(account)'});
            const other=await api.getWelcomeSeen({accountId:'\(other)'});
            let invalidRejected=false;
            try { await api.setWelcomeSeen({accountId:'../invalid'}); } catch { invalidRejected=true; }
            window.webkit.messageHandlers.welcomeProbe.postMessage({firstUnseen:!first.seen,saved:saved.seen,otherUnseen:!other.seen,invalidRejected});
          })().catch(()=>window.webkit.messageHandlers.welcomeProbe.postMessage({failed:true}));
          return true;
        })()
        """, in: webView)
        await fulfillment(of: [saved], timeout: 20)
        webView.reload()
        var ready = false
        for _ in 0..<120 {
            ready = (try? await evaluate("!!window.Capacitor?.Plugins?.PineVelaAppearance && !window.__welcomeDocumentProbe && !!document.querySelector('[data-native-welcome]')", in: webView)) as? Bool == true
            if ready { break }
            try await Task.sleep(nanoseconds: 250_000_000)
        }
        XCTAssertTrue(ready, "The new ephemeral document must still securely reach welcome")
        guard ready else { return }
        let restored = expectation(description: "Welcome preference remains saved outside the ephemeral document")
        probe.receive = { message in
            let result = message.body as? [String: Bool] ?? [:]
            XCTAssertEqual(result["savedAfterReload"], true)
            XCTAssertEqual(result["otherUnseen"], true)
            restored.fulfill()
        }
        _ = try await evaluate("""
        (() => {
          (async () => {
            const api=window.Capacitor.Plugins.PineVelaAppearance;
            const saved=await api.getWelcomeSeen({accountId:'\(account)'});
            const other=await api.getWelcomeSeen({accountId:'\(other)'});
            window.webkit.messageHandlers.welcomeProbe.postMessage({savedAfterReload:saved.seen,otherUnseen:!other.seen});
          })().catch(()=>window.webkit.messageHandlers.welcomeProbe.postMessage({failed:true}));
          return true;
        })()
        """, in: webView)
        await fulfillment(of: [restored], timeout: 20)
    }

    func testNotificationServiceIsEmbeddedAsAnIndependentAppleExtension() throws {
        let plugins = try XCTUnwrap(Bundle.main.builtInPlugInsURL)
        let extensionURL = plugins.appendingPathComponent("PineVelaNotificationService.appex")
        let bundle = try XCTUnwrap(Bundle(url: extensionURL))
        XCTAssertEqual(bundle.bundleIdentifier, "app.pinevela.mobile.notifications")
        XCTAssertEqual(bundle.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String,
                       Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String)
        XCTAssertEqual(bundle.object(forInfoDictionaryKey: "CFBundleVersion") as? String,
                       Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String)
        let settings = try XCTUnwrap(bundle.object(forInfoDictionaryKey: "NSExtension") as? [String: String])
        XCTAssertEqual(settings["NSExtensionPointIdentifier"], "com.apple.usernotifications.service")
        XCTAssertEqual(settings["NSExtensionPrincipalClass"], "PineVelaNotificationService.NotificationService")
        XCTAssertNotNil(bundle.executableURL)
        XCTAssertFalse(FileManager.default.fileExists(atPath: extensionURL.appendingPathComponent("public").path))
        XCTAssertNil(bundle.object(forInfoDictionaryKey: "GIDClientID"))
    }

    func testGoogleOAuthRegistrationAndColdReturnAreNativeOnly() {
        let client = "545083067226-jfd8rd2rrm31npu1ajagfrvc9lp2dvc9.apps.googleusercontent.com"
        let scheme = "com.googleusercontent.apps.545083067226-jfd8rd2rrm31npu1ajagfrvc9lp2dvc9"
        XCTAssertEqual(Bundle.main.object(forInfoDictionaryKey: "GIDClientID") as? String, client)
        XCTAssertEqual(Bundle.main.object(forInfoDictionaryKey: "GIDServerClientID") as? String, "545083067226-n5b90t9d6087bclurtr1n1qf0ck3ot96.apps.googleusercontent.com")
        let types = Bundle.main.object(forInfoDictionaryKey: "CFBundleURLTypes") as? [[String: Any]]
        XCTAssertTrue(types?.contains(where: { ($0["CFBundleURLSchemes"] as? [String])?.contains(scheme) == true }) == true)
        let cold = URL(string: scheme + ":/oauthredirect?code=synthetic&state=synthetic")!
        XCTAssertTrue(PineVelaTransportPlugin.isGoogleReturn(cold))
        XCTAssertFalse(PineVelaTransportPlugin.handleGoogleReturn(cold), "Cold URLs cannot authenticate or reach the Google SDK")
        XCTAssertFalse(PineVelaTransportPlugin.isGoogleReturn(URL(string: "https://foreign.invalid/oauthredirect")!))
    }

    func testWelcomeMaterialUsesUIKitGlassAndAccessibleSolidFallback() {
        let container = UIView(frame: CGRect(x: 0, y: 0, width: 390, height: 844))
        let webView = WKWebView(frame: container.bounds)
        container.addSubview(webView)
        let material = PineVelaWelcomeMaterial(container: container, webView: webView)
        let mode = material.apply(viewport: container.bounds.size, panel: CGRect(x: 20, y: 440, width: 350, height: 300), artwork: CGRect(x: -47, y: 72, width: 484, height: 772))
        XCTAssertNotEqual(mode, "web", "The native material uses the genuine bundled welcome artwork")
        material.configureAccessibility(reducedTransparency: false, increasedContrast: false)
        if #available(iOS 26.0, *) { XCTAssertTrue(material.surface.effect is UIGlassEffect); XCTAssertEqual(material.mode, "liquid-glass") }
        else { XCTAssertTrue(material.surface.effect is UIBlurEffect) }
        material.configureAccessibility(reducedTransparency: true, increasedContrast: false)
        XCTAssertNil(material.surface.effect); XCTAssertEqual(material.mode, "solid")
        XCTAssertEqual(material.hide(), "web"); XCTAssertTrue(material.surface.isHidden)
    }

    func testOnlyTrustedMainFrameCanReachAllowedNativePlugins() async throws {
        let accepted = expectation(description: "Trusted main-frame call")
        accepted.expectedFulfillmentCount = 2
        let frameExecuted = expectation(description: "Untrusted iframe tried to call native")
        let origin = expectation(description: "WebKit serialized parent origin")
        var methods = [String]()
        let sink = Receiver(), probe = Receiver()
        sink.receive = { message in
            let body = message.body as! [String: Any]
            methods.append(body["methodName"] as! String)
            accepted.fulfill()
        }
        probe.receive = { message in
            let body = message.body as! [String: Any]
            if body["frame"] as? Bool == true { frameExecuted.fulfill() }
            if let value = body["origin"] as? String { XCTAssertEqual(value, "capacitor://localhost"); origin.fulfill() }
        }
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        configuration.setURLSchemeHandler(Document(), forURLScheme: "capacitor")
        configuration.userContentController.add(PineVelaBridgeGate(destination: sink), name: "bridge")
        configuration.userContentController.add(probe, name: "probe")
        let webView = WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 844), configuration: configuration)
        webView.load(URLRequest(url: URL(string: "capacitor://localhost/index.html")!))
        await fulfillment(of: [accepted, frameExecuted, origin], timeout: 15)
        XCTAssertEqual(methods, ["main", "permissions"], "Subframes and the generic HTTP proxy never reach Capacitor")
        webView.stopLoading()
        configuration.userContentController.removeAllScriptMessageHandlers()
    }

    func testNotificationInstallationUsesTheActualKeychainAndTrustedBridgeWithoutRegistering() async throws {
        XCTAssertEqual(Bundle.main.object(forInfoDictionaryKey: "PineVelaAPNsEnvironment") as? String, "development")
        for key in ["NSCameraUsageDescription", "NSPhotoLibraryUsageDescription", "NSLocationWhenInUseUsageDescription"] {
            XCTAssertGreaterThan((Bundle.main.object(forInfoDictionaryKey: key) as? String ?? "").count, 20)
        }
        let controller = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { scene in
            (scene as? UIWindowScene)?.windows.first(where: { $0.isKeyWindow })?.rootViewController as? PineVelaViewController
        }.first)
        let webView = try XCTUnwrap(controller.webView)
        var available = false
        for _ in 0..<120 {
            available = (try? await evaluate("!!window.Capacitor?.Plugins?.PineVelaTransport", in: webView)) as? Bool == true
            if available { break }
            try await Task.sleep(nanoseconds: 250_000_000)
        }
        XCTAssertTrue(available)
        guard available else { return }
        let completed = expectation(description: "Native notification capability persisted without APNs registration")
        let probe = Receiver()
        probe.receive = { message in
            XCTAssertTrue(message.frameInfo.isMainFrame)
            let result = message.body as? [String: Bool] ?? [:]
            XCTAssertEqual(result["sameInstallation"], true)
            XCTAssertEqual(result["enabled"], true)
            XCTAssertEqual(result["disabledAfterLogout"], true)
            XCTAssertEqual(result["pushPluginAvailable"], true)
            completed.fulfill()
        }
        webView.configuration.userContentController.add(probe, name: "pushProbe")
        defer { webView.configuration.userContentController.removeScriptMessageHandler(forName: "pushProbe") }
        _ = try await evaluate("""
        (() => {
          (async () => {
            const api=window.Capacitor.Plugins.PineVelaTransport;
            const first=await api.pushInstallation({create:true});
            await api.setPushEnabled({enabled:true});
            const reloaded=await api.pushInstallation({create:false});
            await api.setPushEnabled({enabled:false});
            const loggedOut=await api.pushInstallation({create:false});
            window.webkit.messageHandlers.pushProbe.postMessage({
              sameInstallation:first.installation.id===reloaded.installation.id&&first.installation.secret===reloaded.installation.secret,
              enabled:reloaded.installation.enabled===true,
              disabledAfterLogout:loggedOut.installation.enabled===false&&loggedOut.installation.id===first.installation.id,
              pushPluginAvailable:window.Capacitor.isPluginAvailable('PushNotifications')
            });
          })().catch(()=>window.webkit.messageHandlers.pushProbe.postMessage({failed:true}));
          return true;
        })()
        """, in: webView)
        await fulfillment(of: [completed], timeout: 20)
    }
}

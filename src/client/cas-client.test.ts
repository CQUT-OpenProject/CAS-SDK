import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "vite-plus/test";
import { CasClient, createCasClient } from "./cas-client.js";
import { isCasError, isCasErrorOfKind } from "../errors/cas-error.js";

const APP_CODE = "officeHallApplicationCode";
const TEST_ACCOUNT = "test-account-sdk";
const TEST_PASSWORD = "test-password-sdk";
const TEST_TICKET = "ST-test-ticket-sdk";

async function startMockServer(
  options: {
    loginFailures?: number;
    doLogin?: { code: number; msg: string };
  } = {},
) {
  let remainingLoginFailures = options.loginFailures ?? 0;
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
    if (url.pathname === `/center-auth-server/${APP_CODE}/cas/login` && req.method === "GET") {
      const loggedIn = req.headers.cookie?.includes("logged-in=yes") ?? false;
      if (!loggedIn && remainingLoginFailures > 0) {
        remainingLoginFailures--;
        res.statusCode = 503;
        res.end("server busy");
        return;
      }

      if (!loggedIn) {
        res.statusCode = 200;
        res.setHeader("Set-Cookie", "initial-session=sess123; Path=/");
        res.end("login form");
        return;
      }

      const service = url.searchParams.get("service");
      assert.ok(service);
      const redirect = new URL(service);
      redirect.searchParams.set("ticket", TEST_TICKET);
      res.statusCode = 302;
      res.setHeader("Location", redirect.toString());
      res.end();
      return;
    }

    if (url.pathname === "/center-auth-server/sso/doLogin" && req.method === "POST") {
      res.setHeader("Set-Cookie", "logged-in=yes; Path=/; HttpOnly");
      res.setHeader("Content-Type", "application/json;charset=utf-8");
      res.end(JSON.stringify(options.doLogin ?? { code: 200, msg: "success" }));
      return;
    }

    if (url.pathname === "/center-auth-server/cas/serviceValidate" && req.method === "GET") {
      res.setHeader("Content-Type", "application/xml;charset=utf-8");
      res.end(
        `<cas:serviceResponse xmlns:cas="http://www.yale.edu/tp/cas">
          <cas:authenticationSuccess>
            <cas:user>${TEST_ACCOUNT}</cas:user>
            <cas:uid>${TEST_ACCOUNT}</cas:uid>
            <cas:attributes>
              <cas:user_code>${TEST_ACCOUNT}</cas:user_code>
            </cas:attributes>
          </cas:authenticationSuccess>
        </cas:serviceResponse>`,
      );
      return;
    }

    res.statusCode = 404;
    res.end("not found");
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Could not start mock server");
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const config = { uisBaseUrl: baseUrl, applicationCode: APP_CODE };
  return {
    [Symbol.asyncDispose]: () => server[Symbol.asyncDispose](),
    baseUrl,
    config,
    credentials: {
      account: TEST_ACCOUNT,
      password: TEST_PASSWORD,
      serviceUrl: `${baseUrl}/app/callback`,
    },
  };
}

const rejection = { doLogin: { code: 401, msg: "账号或密码错误" } };

test("CasClient completes full login flow successfully", async () => {
  await using mock = await startMockServer();
  const client = createCasClient(mock.config);
  using result = await client.login({ ...mock.credentials, validate: true });

  assert.equal(result.kind, "validated");
  assert.equal("ticket" in result, false);
  assert.equal(result.validation?.user, TEST_ACCOUNT);
  assert.ok(result.cookieJar.getCookieString(mock.baseUrl).includes("logged-in=yes"));
});

test("CasClient safeLogin returns Result pattern object", async () => {
  await using mock = await startMockServer();
  const client = createCasClient(mock.config);
  const okResult = await client.safeLogin({ ...mock.credentials, validate: true });

  assert.equal(okResult.ok, true);
  assert.equal(okResult.data.kind, "validated");
  okResult.data.dispose();
});

test("CasClient safeLogin handles rejection with typed Result error", async () => {
  await using mock = await startMockServer(rejection);
  const client = createCasClient(mock.config);
  const failResult = await client.safeLogin({ ...mock.credentials, password: "wrong-password" });

  assert.equal(failResult.ok, false);
  assert.ok(isCasError(failResult.error));
  assert.ok(isCasErrorOfKind(failResult.error, "AUTH_FAILED"));
  assert.equal(failResult.error.message, "Campus credentials rejected");
});

test("CasClient retries transient login failures", async () => {
  await using mock = await startMockServer({ loginFailures: 1 });
  const client = new CasClient(mock.config);
  using result = await client.login(mock.credentials);
  assert.equal(result.ticket, TEST_TICKET);
});

test("CasClient throws AUTH_FAILED when credentials rejected", async () => {
  await using mock = await startMockServer(rejection);
  const client = new CasClient(mock.config);
  await assert.rejects(
    client.login({ ...mock.credentials, password: "wrong-password" }),
    (err: unknown) => {
      if (!isCasErrorOfKind(err, "AUTH_FAILED")) return false;
      assert.equal(err.message, "Campus credentials rejected");
      return true;
    },
  );
});

test("login result owns and disposes its session", async () => {
  await using mock = await startMockServer();
  const client = createCasClient({ uisBaseUrl: mock.baseUrl });
  const result = await client.login({
    ...mock.credentials,
    serviceUrl: `${mock.baseUrl}/callback`,
  });
  assert.ok(result.cookieJar.getCookies(mock.baseUrl).length);
  result.dispose();
  result[Symbol.dispose]();
  assert.equal(result.cookieJar.getCookies(mock.baseUrl).length, 0);
});

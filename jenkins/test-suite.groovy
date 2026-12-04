// The Zulip test suites, run by jenkins/build-package and jenkins/test, which
// load this file and call run(), then finish() to report the results as the
// "Zulip Test Suite" GitHub check.
//
// The test suites replace upstream's .github/workflows/zulip-ci.yml, which
// cannot run here: the organization's no-actions-fork policy blocks workflow
// runs on forks. They mirror that workflow and tools/test-all, so when merging
// upstream, compare them and update the suites below to match. Differences
// from upstream: only the OS of the zulip-ci image is tested rather than the
// whole distro matrix, the documentation suites are not run, and coverage
// thresholds are not enforced (they do not detect breakage, and make the node
// tests run serially).

import groovy.transform.Field

@Field final String CHECK_NAME = 'Zulip Test Suite'

// "<pod>: <suite>" -> [status, seconds], recorded as suites finish and
// summarized in the GitHub check.
@Field Map suiteResults = [:]

// Tag of the drc/jenkins/zulip-ci image that the test pods run.
@Field String ciImageVersion

// The caller's own suites, which run on its agent, in its checkout.
@Field List<Map> agentGroups = []

// The caller's own pods, which run alongside the test pods and, like them, are
// deleted as soon as their suites finish.
@Field List<Map> callerPods = []

void run(String imageVersion, List<Map> callerGroups, List<Map> extraPods = []) {
  ciImageVersion = imageVersion
  agentGroups = callerGroups
  callerPods = extraPods
  publishChecks(name: CHECK_NAME, status: 'IN_PROGRESS', conclusion: 'NONE',
    title: 'Running tests', detailsURL: "${env.BUILD_URL}console")
  env.CHECK_STARTED = 'true'
  // Each pod provisions its own checkout and runs its suites in order.
  Map branches = [:]
  for (Map pod : testPods()) {
    Map branchPod = pod
    branches[pod.name] = { runPod(branchPod) }
  }
  for (Map group : agentGroups) {
    Map branchGroup = group
    branches[group.name] = { runSuites(branchGroup) }
  }
  parallel branches
}

List<Map> testPods() {
  return [backendPod(), frontendPod()] + callerPods
}

// Every suite reported in the GitHub check.
List<Map> suiteGroups() {
  return testPods() + agentGroups
}

Map backendPod() {
  String cpu = '6'
  return [
    name: 'Backend',
    cpu: cpu,
    memory: '12Gi',
    suites: [
      provisionSuite(),
      venvSuite('Tools tests', './tools/test-tools'),
      venvSuite('Codespell', './tools/run-codespell'),
      venvSuite('Backend lint', '''
        echo "Test suite is running under $(python --version)."
        # gitlint is skipped, as upstream does, because it is flaky.
        ./tools/lint --groups=backend --skip=gitlint,mypy
      '''),
      venvSuite('Backend tests', "./tools/test-backend --parallel=${cpu} --include-webhooks --include-transaction-tests --ban-console-output"),
      venvSuite('Mypy', '''
        ./tools/run-mypy --version
        ./tools/run-mypy
      '''),
      venvSuite('Lockfile check', 'env -u PYTHONDEVMODE -u PYTHONWARNINGS uv lock --check'),
      venvSuite('Migrations', './tools/test-migrations'),
      venvSuite('Repository checks', '''
        ./tools/setup/optimize-svg --check
        ./tools/setup/generate_integration_bots_avatars.py --check-missing
        ./tools/ci/check-executables
      '''),
      venvSuite('Database compatibility', '''
        # This check must not rely on static/generated, which might not be up
        # to date at that point in upgrade-zulip-stage-2. Restore the
        # permissions even on failure, since later suites still run.
        trap 'chmod 755 static/generated web/generated' EXIT
        chmod 000 static/generated web/generated
        ./scripts/lib/check-database-compatibility
      '''),
      untrackedFilesSuite(),
      [name: 'Dev database build', command: './tools/ci/setup-backend'],
    ],
  ]
}

Map frontendPod() {
  return [
    name: 'Frontend',
    cpu: '4',
    memory: '12Gi',
    artifacts: 'var/puppeteer/**',
    suites: [
      provisionSuite(),
      venvSuite('API tests', './tools/test-api'),
      venvSuite('Node tests', './tools/test-js-with-node'),
      venvSuite('Frontend lint', './tools/lint --groups=frontend --skip=gitlint'),
      venvSuite('Schemas', './tools/check-schemas'),
      venvSuite('Capitalization and i18n', '''
        ./manage.py makemessages --locale en
        ./tools/check-capitalization --no-generate
        ./tools/check-frontend-i18n --no-generate
      '''),
      venvSuite('Puppeteer tests', './tools/test-js-with-puppeteer'),
      [name: 'pnpm dedupe', command: 'pnpm dedupe --check'],
      untrackedFilesSuite(),
    ],
  ]
}

// Nothing else can run in a pod whose provisioning failed, so it stops there.
Map provisionSuite() {
  return [name: 'Provision', command: './tools/ci/setup-backend --skip-dev-db-build', stopOnFailure: true]
}

// Upstream activates the virtualenv before every step after provisioning.
Map venvSuite(String name, String commands) {
  return [name: name, command: 'source tools/ci/activate-venv\n' + commands]
}

// Finds files that provisioning or the test suites created without them being
// committed or git-ignored.
Map untrackedFilesSuite() {
  return [name: 'Untracked files', command: '''
    untracked="$(git ls-files --exclude-standard --others)"
    if [ -n "$untracked" ]; then
      echo "Error: untracked files:" >&2
      echo "$untracked" >&2
      exit 1
    fi
  ''']
}

// Runs before every suite: a failing command fails the suite, and HOME is the
// passwd entry's home directory, as upstream's zulip-ci.yml sets it
// (HOME: /home/github/). libpq finds ~/.pgpass through the passwd entry, while
// tools/setup/postgresql-init-dev-db writes it to $HOME.
String shellSetup() {
  return '''#!/bin/bash
    set -eo pipefail
    HOME="$(getent passwd "$(id -u)" | cut -d: -f6 || true)"
    [ -n "$HOME" ] || { echo "No home directory in the passwd entry for uid $(id -u)." >&2; exit 1; }
    export HOME
    set -x
  '''
}

void runPod(Map pod) {
  drc_k8_node(templates: [
    [name: 'zulip-ci', isDefault: true, config: [cpu: pod.cpu, memory: pod.memory, version: ciImageVersion]]
  ]) {
    checkout scm
    try {
      runSuites(pod)
    } finally {
      if (pod.artifacts) {
        archiveArtifacts artifacts: pod.artifacts, allowEmptyArchive: true
      }
    }
  }
}

void runSuites(Map group) {
  for (Map suite : group.suites) {
    runSuite(group.name, suite)
  }
}

// Later suites still run after a failure so that one run reports every broken
// suite, unless the failed suite is one the rest of the pod depends on.
void runSuite(String podName, Map suite) {
  String key = suiteKey(podName, suite.name)
  stage(key) {
    long started = System.currentTimeMillis()
    String status = 'Interrupted'
    try {
      int exitCode = sh(label: suite.name, script: shellSetup() + suite.command, returnStatus: true)
      status = exitCode == 0 ? 'Passed' : 'Failed'
      if (exitCode != 0) {
        if (suite.stopOnFailure) {
          error("${suite.name} failed with exit code ${exitCode}.")
        }
        catchError(buildResult: 'FAILURE', stageResult: 'FAILURE') {
          error("${suite.name} failed with exit code ${exitCode}.")
        }
      }
    } finally {
      suiteResults[key] = [status: status, seconds: Math.floorDiv(System.currentTimeMillis() - started, 1000L)]
    }
  }
}

boolean allSuitesPassed() {
  for (Map group : suiteGroups()) {
    for (Map suite : group.suites) {
      Map outcome = suiteResults[suiteKey(group.name, suite.name)]
      if (!outcome || outcome.status != 'Passed') {
        return false
      }
    }
  }
  return true
}

// The check reports only these suites; jenkins/build-package's package build
// and deploy are reported by the build result.
void finish() {
  if (!env.CHECK_STARTED) {
    echo 'Skipping GitHub check: the tests did not start.'
    return
  }

  String conclusion = 'FAILURE'
  String title = 'Tests failed'
  if (allSuitesPassed()) {
    conclusion = 'SUCCESS'
    title = 'All tests passed'
  } else if (currentBuild.currentResult == 'ABORTED') {
    conclusion = 'CANCELED'
    title = 'Tests aborted'
  }
  List<String> summary = ['| Pod | Suite | Result | Duration |', '| --- | --- | --- | --- |']
  for (Map group : suiteGroups()) {
    for (Map suite : group.suites) {
      Map outcome = suiteResults[suiteKey(group.name, suite.name)]
      String status = outcome ? outcome.status : 'Not run'
      String duration = outcome ? formatDuration(outcome.seconds) : '-'
      String marked = status == 'Passed' ? status : "**${status}**"
      summary << "| ${group.name} | ${suite.name} | ${marked} | ${duration} |"
    }
  }
  publishChecks(name: CHECK_NAME, conclusion: conclusion, title: title,
    summary: summary.join('\n'), detailsURL: "${env.BUILD_URL}console")
}

String suiteKey(String podName, String suiteName) {
  return podName + ': ' + suiteName
}

String formatDuration(long seconds) {
  return "${Math.floorDiv(seconds, 60L)}m ${Math.floorMod(seconds, 60L)}s"
}

return this

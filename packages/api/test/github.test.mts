// GitHub connect helpers shared by web and mobile.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { githubErrorCode, githubErrorMessage, isGithubUrl, parseGithubCallback } from '../src/github.ts'

test('callback: completes only with the matching saved state', () => {
  assert.deepEqual(parseGithubCallback('?code=abc&state=s1', 's1'), { kind: 'complete', state: 's1', code: 'abc' })
  assert.equal(parseGithubCallback('?code=abc&state=s1', 's2').kind, 'error')
  assert.equal(parseGithubCallback('?code=abc&state=s1', null).kind, 'error')
  assert.equal(parseGithubCallback('?state=s1', 's1').kind, 'error')
})

test('callback: cancel, install return and plain visits', () => {
  assert.deepEqual(parseGithubCallback('?error=access_denied&state=s1', 's1'), {
    kind: 'error',
    message: 'GitHub connection was cancelled.',
  })
  assert.equal(parseGithubCallback('?installation_id=9&setup_action=install', null).kind, 'installed')
  assert.equal(parseGithubCallback('?setup_action=update', null).kind, 'installed')
  assert.equal(parseGithubCallback('', null).kind, 'none')
})

test('only github.com over https is an allowed destination', () => {
  assert.equal(isGithubUrl('https://github.com/login/oauth/authorize?client_id=x'), true)
  assert.equal(isGithubUrl('http://github.com/login'), false)
  assert.equal(isGithubUrl('https://github.com.evil.test/login'), false)
  assert.equal(isGithubUrl('https://user:pw@github.com/'), false)
  assert.equal(isGithubUrl('javascript:alert(1)'), false)
})

test('error codes come from the problem-details type', () => {
  const err = { message: 'x', body: { type: 'https://api.hatch.app/errors/github_reconnect_required' } }
  assert.equal(githubErrorCode(err), 'github_reconnect_required')
  assert.match(githubErrorMessage(err), /Connect GitHub again/)
  assert.equal(githubErrorCode({ body: { type: 'https://api.hatch.app/errors/http-500' } }), null)
  assert.equal(githubErrorMessage(new Error('boom')), 'boom')
})

# Incident: 2026-12-02 16-36-46 UTC

## Summary

On December 2, 2026, JWT Pizza orders failed during a scheduled chaos-testing exercise. The injected failure affected the Pizza Factory, which returned HTTP 500 responses with the message `chaos monkey`. The JWT Pizza service then returned HTTP 500 responses stating that it could not fulfill orders at the factory.

The first failure found in the reviewed logs occurred at 16:36:46 UTC. Both the order-failure and factory-failure alerts registered at approximately 16:38:55 UTC. After the factory support link was opened, the support endpoint reported that the problem was resolved. A successful order was recorded at 17:07:12 UTC.

The observed impact lasted approximately 30 minutes and 26 seconds, measured from the first reviewed failure to the first confirmed successful order after the failure. The exact start and end of impact are not known. The incident was treated as high priority for this exercise because pizza orders were failing; no formal severity level was assigned.

## Detection

Grafana detected the incident through two alert rules:

- **JWT Pizza Order Failures**
- **JWT Pizza Factory Failures**

The alert groups registered at 16:38:55 UTC and 16:38:57 UTC, respectively. The escalation chain sent email notifications, and Grafana recorded successful delivery. The order-failure alert was acknowledged at 16:44:51 UTC, and the factory-failure alert was acknowledged at 16:45:04 UTC.

The first reviewed failure occurred at 16:36:46 UTC, approximately two minutes before the alerts registered. Detection time could be improved by evaluating whether a shorter pending period is appropriate for repeated order failures. Faster response could also be supported by using a phone or push notification in addition to email.

## Impact

During the observed incident, pizza order requests failed with HTTP 500 responses. The JWT Pizza service reported `Failed to fulfill order at factory`, and the factory response reported `chaos monkey`.

Menu requests continued to return HTTP 200 in the reviewed logs, so the menu remained accessible in the requests observed during the incident.

The observed impact window was approximately 16:36:46–17:07:12 UTC on December 2, 2026. This is based on the earliest failure and a subsequent successful order found in the reviewed logs; it is not a verified exact outage duration.

The total number and percentage of affected users and orders were not determined. Support-ticket and social-media impact were not measured.

## Timeline

All times are UTC on December 2, 2026. The Grafana screenshots displayed local time as UTC−7.

- **16:36:46** — First reviewed Pizza Factory failure: `POST /api/order` returned HTTP 500 with the message `chaos monkey`.
- **16:37:38–16:42:51** — Additional factory requests returned HTTP 500.
- **16:38:55** — The JWT Pizza Order Failures alert group registered in Grafana IRM.
- **16:38:57** — The JWT Pizza Factory Failures alert group registered.
- **16:38:57–16:39:00** — Grafana recorded successful email notifications for both alert groups.
- **16:44:51** — The order-failure alert was acknowledged.
- **16:44:54** — The order-failure alert group was manually marked resolved.
- **16:45:04** — The factory-failure alert was acknowledged.
- **16:45:06** — The factory-failure alert group was manually marked resolved.
- **16:46:18** — Logs showed that orders were still failing. The service returned `Failed to fulfill order at factory`, and the factory returned `chaos monkey`.
- **17:00:11–17:00:21** — The alert groups were reopened after continued errors were identified.
- **17:06:42** — An order failed with HTTP 500. The response included a factory support link.
- **Between 17:06:42 and 17:07:12** — The support link from a failed-order response was opened. The endpoint returned `Problem resolved. Pizza is back on the menu!` The precise time the link was opened was not recorded.
- **17:07:12** — A subsequent order returned HTTP 200. The factory account was also observed in the `Calm` state.
- **17:08:17–17:08:22** — The two Grafana IRM alert groups were manually marked resolved again.
- **Approximately 17:13** — The latest alert-group entries showed the alerts resolved at the source. Both alert rules were later confirmed to be Normal.

## Response

Urim Eom responded to the alerts by reviewing the Grafana IRM alert groups, acknowledging them, and inspecting the JWT Pizza service logs in Grafana Explore.

The logs showed repeated HTTP 500 responses from the Pizza Factory. A failed-order response included a `followLinkToEndChaos` support link. The link was opened, and the support endpoint reported that the problem was resolved.

Both alert groups were initially marked resolved before the order failures had stopped. They were subsequently reopened when continued failures were recognized. This was an alert-management action; it did not itself repair the factory.

An obstacle during investigation was that the support URL was redacted in Grafana logs. The original link was obtained from the browser's order response.

## Root cause

The failure was caused by the scheduled chaos injection in the Pizza Factory. During the exercise, the factory returned HTTP 500 responses with the message `chaos monkey`, preventing JWT Pizza from fulfilling affected orders.

The available logs do not identify a more specific internal factory defect. The evidence supports the injected factory failure as the cause of the observed order errors.

## Resolution

The support link supplied in a failed-order response was opened. The support endpoint responded that the problem was resolved. Afterward, the Pizza Factory account showed `Calm`, and an order returned HTTP 200 at 17:07:12 UTC.

Both Grafana alert rules later returned to Normal. No JWT Pizza code changes were made during the incident.

Time to mitigation could be improved by documenting where to find the support link and checking an actual order response immediately after acknowledging the alert. Alert groups should be marked resolved only after confirming that the underlying failures have stopped.

## Prevention

This was an intentional failure for a chaos-testing exercise. The exercise demonstrated that a failure in the external Pizza Factory can prevent JWT Pizza from fulfilling orders even when menu requests continue to work.

No earlier incident with the same root cause was identified during this review. Future tests should verify order fulfillment as well as menu availability so that dependency failures are detected.

## Alert changes

Before the incident, the **JWT Pizza Factory Failures** alert was created to monitor increases in `pizza_creation_failures_total` over a five-minute window. It was configured to alert when the increase was above zero, with a one-minute evaluation interval and a one-minute pending period. Notifications were routed through the JWT Pizza DevOps contact and Grafana IRM escalation chain.

The existing **JWT Pizza Order Failures** alert also detected the incident. Both alerts registered and Grafana recorded successful email notifications. No alert rules were changed after the incident.

## Action items

The following are proposed follow-up actions. Owners, deadlines, and tracking locations had not been assigned at the time of this report.

1. **Document the recovery process:** Add a playbook explaining how to locate and open the factory support link and verify recovery with a successful order.
2. **Improve alert handling:** Add a reminder to acknowledge first and resolve the alert group only after confirming that order failures have stopped.
3. **Review notification speed:** Consider adding a phone or mobile push notification alongside email and evaluate whether the alert pending period is appropriate.
4. **Verify dependency monitoring:** Continue monitoring factory failures and test that the alert fires when a normal-sized order fails.
5. **Review alert coverage:** Investigate why the order HTTP failure counter did not increase during the earlier large-order test, even though the pizza-creation failure metric recorded that factory failure.
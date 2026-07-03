/**
 * A realistic sample so a reviewer can run a full screening in one click, no
 * setup. Deliberately imperfect (a genuine must-have gap) so the harness has
 * something real to reason about rather than a rubber-stamp "yes".
 */
export const SAMPLE_SCREENING = {
  jobTitle: "Senior Backend Engineer (Payments)",
  jobDescription: `We're hiring a Senior Backend Engineer for our payments platform.

Must-haves:
- 5+ years building production backend services
- Strong Go OR Java
- Experience designing distributed systems at scale (high throughput, fault tolerance)
- Hands-on AWS
- Professional experience handling money movement / payments

Nice-to-haves:
- Kubernetes
- Event-driven architecture (Kafka, SQS)
- Prior experience at a high-growth startup

You'll own core transaction services, so reliability and clear communication matter as much as raw coding.`,
  candidateName: "Alex Rivera",
  resumeText: `Alex Rivera — Backend Engineer

Experience
- Senior Backend Engineer, PayLoop (fintech), 2021–present (3 yrs)
  Built payment processing services in Go handling ~2M transactions/day on AWS (ECS, DynamoDB, SQS).
  Led migration to an event-driven architecture with Kafka, cutting p99 latency 40%.
  Mentored 3 junior engineers; owned on-call for the transactions service.
- Backend Engineer, ShipRight (logistics), 2018–2021 (3 yrs)
  Java/Spring microservices for order routing. Introduced integration testing that cut prod incidents 30%.

Skills: Go, Java, AWS, Kafka, DynamoDB, PostgreSQL, distributed systems, REST/gRPC
Education: B.S. Computer Science, State University, 2018`,
};

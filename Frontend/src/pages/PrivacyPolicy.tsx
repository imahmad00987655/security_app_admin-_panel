import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";

const PrivacyPolicy: React.FC = () => {
  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-gradient-to-br from-[#0a1f44] via-[#123a74] to-[#0e1229] text-white">
      <Card className="max-w-4xl w-full bg-white/10 backdrop-blur-md border border-white/20 shadow-[0_0_30px_rgba(255,255,255,0.1)] rounded-2xl">
        <CardHeader className="text-center border-b border-white/10 pb-4">
          <CardTitle className="text-3xl font-semibold text-white tracking-wide">
            Guard Track Mobile App – Privacy Policy
          </CardTitle>
          <p className="text-sm text-gray-300 mt-2">
            Last Updated: {new Date().toLocaleDateString()}
          </p>
        </CardHeader>

        <CardContent>
          <ScrollArea className="h-[70vh] pr-4 space-y-6 leading-relaxed text-gray-100">
            <section>
              <h2 className="text-xl font-semibold text-blue-300 mb-2">
                Overview
              </h2>
              <p>
                Guard Track is a mobile application designed for efficient
                security firm management, catering to both security officers and
                site owners (clients or property managers). We are committed to
                protecting your privacy by securely collecting, using, and
                storing personal data in compliance with applicable data
                protection and privacy laws.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-blue-300 mb-2">
                Officer Side (For Officers Only)
              </h2>
              <p>
                <strong>Data Collected:</strong> Name, employee ID, contact
                details (phone, email), shift schedules, location data (for
                patrol scans), and incident reports.
              </p>
              <p>
                <strong>Purpose:</strong> To manage and assign shifts, verify
                site presence, enable real-time reporting, facilitate
                communication, and optimize the app’s performance.
              </p>
              <p>
                <strong>Data Sharing:</strong> Shared internally with
                supervisors and site owners for operational and safety purposes.
                Not shared externally without explicit consent or legal
                obligation.
              </p>
              <p>
                <strong>Data Security:</strong> All officer data is encrypted
                during transmission and storage. Access is limited to authorized
                personnel, with regular security audits to ensure compliance.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-blue-300 mb-2">
                Site Owner Side (For Site Owners Only)
              </h2>
              <p>
                <strong>Data Collected:</strong> Name, contact details, property
                details, incident reports, and app usage data.
              </p>
              <p>
                <strong>Purpose:</strong> To provide real-time security updates,
                enable communication with the security firm, and enhance app
                functionality through feedback and analytics.
              </p>
              <p>
                <strong>Data Sharing:</strong> Shared only with the contracted
                security firm for coordination and property management. Not
                shared with third parties without consent or legal necessity.
              </p>
              <p>
                <strong>Data Security:</strong> All information is encrypted and
                protected with role-based access controls following
                industry-standard practices.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-blue-300 mb-2">
                General Provisions
              </h2>
              <ul className="list-disc pl-5 space-y-2">
                <li>
                  <strong>Data Retention:</strong> Retained only as long as
                  required for app functionality, legal, or operational reasons.
                  Deletion requests are honored per applicable regulations.
                </li>
                <li>
                  <strong>User Rights:</strong> You can access, modify, or
                  delete your personal data through app settings or by emailing{" "}
                  <a
                    href="mailto:info@falconfm.co.uk"
                    className="text-blue-300 underline hover:text-blue-400"
                  >
                    info@falconfm.co.uk
                  </a>
                  .
                </li>
                <li>
                  <strong>Policy Updates:</strong> Significant updates will be
                  communicated via the app or email. Continued use implies
                  acceptance of the revised policy.
                </li>
                <li>
                  <strong>Third-Party Services:</strong> Guard Track may use
                  third-party tools (maps, push notifications, analytics) that
                  have their own privacy practices. We encourage users to review
                  them.
                </li>
                <li>
                  <strong>Children’s Privacy:</strong> Guard Track is not
                  directed at individuals under 16 years of age and does not
                  knowingly collect data from minors.
                </li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-blue-300 mb-2">
                Contact Us
              </h2>
              <p>
                If you have any questions, requests, or concerns regarding this
                Privacy Policy, please contact our Data Protection Officer at:
              </p>
              <div className="mt-3 space-y-1">
                <p>
                  <strong>Email:</strong>{" "}
                  <a
                    href="mailto:info@falconfm.co.uk"
                    className="text-blue-300 underline hover:text-blue-400"
                  >
                    info@falconfm.co.uk
                  </a>
                </p>
                <p>
                  <strong>Company:</strong> Falcon Facilities Management Ltd.
                </p>
                <p>
                  <strong>Application:</strong> Guard Track Mobile App
                </p>
              </div>
            </section>

            <div className="border-t border-white/20 pt-4 text-center text-gray-400 text-sm">
              © {new Date().getFullYear()} Falcon Facilities Management Ltd. All
              rights reserved.
            </div>
          </ScrollArea>
        </CardContent>
      </Card>
    </div>
  );
};

export default PrivacyPolicy;

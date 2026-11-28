import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import gallery1 from "@/assets/gallery-1.jpg";
import gallery2 from "@/assets/gallery-2.jpg";
import gallery4 from "@/assets/gallery-4.jpg";
import { useSEO } from "@/hooks/useSEO";
import { seoData } from "@/lib/seoData";
import { Fragment } from "react";

const Media = () => {
  useSEO(seoData.media);
  const mediaItems = [
    { type: "image", src: "/media/sauna-0190.jpg", alt: "Cedar sauna with a glass door and entry step beside a backyard fence" },
    { type: "image", src: "/media/sauna-0167.jpg", alt: "Cedar sauna beneath a covered patio with string lights" },
    { type: "image", src: "/media/sauna-0147.jpg", alt: "Flat-roof cedar sauna installed indoors beside a living room window" },
    { type: "image", src: "/media/sauna-0133.jpg", alt: "Front view of a cedar sauna illuminated by warm garden lighting at night" },
    { type: "image", src: "/media/sauna-0131.jpg", alt: "Cedar sauna and entry step surrounded by a warmly lit garden at night" },
    { type: "image", src: "/media/sauna-0080.jpg", alt: "Cedar sauna nestled among lush garden plants and tall trees" },
    { type: "image", src: "/media/sauna-0039.jpg", alt: "Cedar sauna with an entry step beside a concrete garden wall" },
    { type: "image", src: "/media/sauna-0027.jpg", alt: "Front view of a cedar sauna beside a backyard lawn and wooden fence" },
    { type: "video", src: "/media/billwalkthrough.mp4" },
    { type: "image", src: "/media/upload-3.jpeg", alt: "Outdoor steam sauna rental in San Francisco garden" },
    { type: "image", src: "/media/upload-4.jpeg", alt: "Outdoor steam sauna with copper roof in SF backyard" },
    { type: "image", src: "/media/upload-2.jpeg", alt: "Interior cedar walls of outdoor steam sauna in Bay Area backyard" },
    { type: "image", src: "/media/upload-10.jpeg", alt: "Outdoor steam sauna installation beside SF home with cedar siding" },
    { type: "image", src: "/media/upload-11.jpeg", alt: "SF Sauna branded outdoor steam sauna in San Francisco side yard" },
    { type: "video", src: "/media/0531_1.mp4" },
    { type: "image", src: "/media/upload-16.jpeg", alt: "Outdoor steam sauna with red roof on Bay Area deck with treetop views" },
    { type: "image", src: "/media/upload-15.jpeg", alt: "Outdoor steam sauna rental in San Francisco backyard with garden patio" },
    { type: "video", src: "/media/0531_1_1.mp4" },
    { type: "image", src: "/media/upload-1.jpeg", alt: "Outdoor steam sauna installed beside San Francisco home" },
    { type: "image", src: "/media/upload-5.jpeg", alt: "SF Sauna branded outdoor steam sauna installed on patio" },
    { type: "video", src: "/media/dylantimelapse.mp4" },
    { type: "image", src: "/media/upload-8.jpeg", alt: "Outdoor steam sauna installed in lush Bay Area backyard" },
    { type: "image", src: "/media/upload-9.jpeg", alt: "Rooftop outdoor steam sauna with San Francisco skyline view" },
    { type: "video", src: "/media/0804_1.mp4" },
    { type: "video", src: "/media/IMG_6475_2.mp4" },
    { type: "video", src: "/media/0804.mp4" },
    { type: "video", src: "/media/IMG_6591.mp4" },
    { type: "image", src: gallery1, alt: "Indoor infrared sauna installed in San Francisco apartment" },
    { type: "video", src: "/media/0804_3.mp4" },
    { type: "image", src: gallery2, alt: "Steam sauna rental in Bay Area home" },
    { type: "video", src: "/media/0804_4.mp4" },
    { type: "video", src: "/media/gallery-video.mp4" },
    { type: "image", src: gallery4, alt: "Outdoor home sauna installation in Marin County" },
    { type: "video", src: "/media/0804_5.mp4" },
    { type: "video", src: "/media/IMG_6595.mp4" },
    { type: "video", src: "/media/0804_8.mp4" },
    { type: "video", src: "/media/0804_9.mp4" },
    { type: "video", src: "/media/0804_10.mp4" },
    { type: "video", src: "/media/IMG_5789_1.mp4" },
  ];

  return (
    <div className="min-h-screen bg-background">
      <Header />
      
      <main className="pt-24 pb-16">
        <div className="container mx-auto px-4">
          <div className="text-center mb-12">
            <h1 className="text-4xl md:text-5xl font-semibold text-foreground mb-4">
              Media Gallery
            </h1>
            <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
              See our saunas in action and experience the joy our customers have shared with us
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {mediaItems.map((item, index) => (
              <Fragment key={item.src}>
                <div key={index} className="overflow-hidden">
                  {item.type === "image" ? (
                    <img
                      src={item.src}
                      alt={item.alt || "Sauna rental installation in San Francisco Bay Area"}
                      loading="lazy"
                      className="w-full h-auto"
                    />
                  ) : (
                    <video
                      autoPlay
                      muted
                      loop
                      playsInline
                      className="w-full h-auto cursor-pointer"
                      preload="metadata"
                      onClick={(e) => {
                        const video = e.currentTarget;
                        if (video.paused) {
                          video.play();
                        } else {
                          video.pause();
                        }
                      }}
                    >
                      <source src={item.src} type="video/mp4" />
                      Your browser does not support the video tag.
                    </video>
                  )}
                </div>
                {(index + 1) % 2 === 0 && (
                  <div key={`cta-${index}`} className="flex items-center justify-center p-8 bg-cedar-section">
                    <Link to="/learn-more">
                      <Button size="lg" className="bg-accent hover:bg-accent-dark text-white">
                        Ask a question
                      </Button>
                    </Link>
                  </div>
                )}
              </Fragment>
            ))}
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default Media;
